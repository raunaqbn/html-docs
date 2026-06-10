'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BlockType } from './block-types'

interface SlashState {
  regionKey: string
  /** Viewport-space rect of the caret (just after the typed "/"). */
  caretRect: { top: number; left: number; height: number }
  /** Live filter text — what the user typed AFTER the "/". */
  query: string
  /** Where in the region's textContent the "/" sits. Used by the
   *  insert handler to decide convert-current vs insert-below. */
  slashAtOffset: number
  /**
   * The region's innerHTML at the EXACT moment the slash menu opened —
   * before the user typed any "/" or query characters. On pick we
   * restore the region to this snapshot, then re-apply the chosen
   * block transform. Eliminates every class of "/Hea leftover" bug
   * because we don't try to surgically diff what the user typed; we
   * just rewind to the known-good pre-slash state.
   */
  preSlashSnapshot: string
}

interface UseSlashTriggerOpts {
  /** Shadow root to attach listeners to. Null until ShadowDomViewer mounts. */
  shadowRoot: ShadowRoot | null
  /** Whether the trigger is active. Disable in read-only mode. */
  enabled: boolean
  /**
   * Called when the user picks a block type from the menu. The hook
   * removes the typed "/query" from the region's DOM via Range so
   * inline formatting (<strong>, <em>, links) survives, then hands the
   * cleaned innerHTML and a blank flag to the caller.
   *
   * Caller decides:
   *   • If regionIsBlank → convertRegionType current block (and persist
   *     empty content first to clear any residue).
   *   • Otherwise → save regionInnerHtml back into the current region,
   *     then insertBlockAfter for the picked type below.
   */
  onInsert: (
    regionKey: string,
    type: BlockType,
    ctx: {
      regionInnerHtml: string
      regionIsBlank: boolean
    },
  ) => void
}

/**
 * Detects the user typing "/" inside any editable region in the shadow
 * root, opens a slash-command popover anchored at the caret, tracks the
 * live filter as they keep typing, and calls onInsert when they pick.
 *
 * Trigger condition (v2): ANY "/" keystroke inside a [data-editable-
 * region] opens the menu. Previously gated on empty/start which broke
 * the most common Notion flow ("type a sentence then /image to add an
 * image below"). False positives on URLs (http://) etc. dismiss
 * automatically when the live query stops matching any block type.
 *
 * Positioning: measurement is deferred via requestAnimationFrame so the
 * "/" character has actually landed in the DOM before we read its rect.
 * Reading on the keydown event itself returned the previous caret's
 * rect (which for an empty region was 0,0,0,0 — hence menu appearing
 * at the top-left of the viewport).
 */
export function useSlashTrigger({
  shadowRoot,
  enabled,
  onInsert,
}: UseSlashTriggerOpts) {
  const [state, setState] = useState<SlashState | null>(null)

  const closeMenu = useCallback(() => setState(null), [])

  // Read the current selection from the shadow root. shadowRoot.getSelection
  // is Chrome-only; document.getSelection is the fallback for Firefox/Safari.
  const getSel = useCallback((): Selection | null => {
    if (!shadowRoot) return null
    return (
      (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    )
  }, [shadowRoot])

  // Walk up from a node to find the enclosing editable region element.
  const findRegion = useCallback(
    (node: Node | null): HTMLElement | null => {
      while (node && node !== shadowRoot) {
        if (
          node.nodeType === 1 &&
          (node as HTMLElement).hasAttribute?.('data-editable-region')
        ) {
          return node as HTMLElement
        }
        node = node.parentNode
      }
      return null
    },
    [shadowRoot],
  )

  // Compute the caret's viewport rect. Falls back to the region's rect
  // if the collapsed range yields a zero rect (happens when the caret
  // is between two adjacent inline elements with no surrounding text
  // node — common in fresh empty regions).
  const measureCaret = useCallback(
    (): { rect: { top: number; left: number; height: number }; regionEl: HTMLElement; offset: number } | null => {
      const sel = getSel()
      if (!sel || sel.rangeCount === 0) return null
      const range = sel.getRangeAt(0)
      const regionEl = findRegion(range.startContainer)
      if (!regionEl) return null

      let rect = range.getBoundingClientRect()
      // Zero-rect fallback: insert a temporary marker, measure it, remove it.
      // This works around the empty-text-node case where range.getBCR returns
      // 0,0,0,0 instead of the actual caret position.
      if (rect.width === 0 && rect.height === 0) {
        const marker = document.createElement('span')
        // Zero-width but non-empty so the browser lays it out and gives
        // it a real rect. Use a zero-width space so it doesn't shift
        // surrounding text visually.
        marker.textContent = '​'
        try {
          range.insertNode(marker)
          rect = marker.getBoundingClientRect()
        } catch {
          rect = regionEl.getBoundingClientRect()
        }
        // Pull the marker right back out so it doesn't end up in the
        // saved region content. parent + remove (not range.deleteContents
        // because we don't want to nuke the actual caret).
        marker.parentNode?.removeChild(marker)
        // Restore the caret position; insertNode shifts the range past
        // the marker, so collapse back to the original spot.
        sel.removeAllRanges()
        const restoreRange = document.createRange()
        try {
          restoreRange.setStart(range.startContainer, range.startOffset)
          restoreRange.collapse(true)
          sel.addRange(restoreRange)
        } catch {
          /* selection API can throw if the container moved; ignore */
        }
      }

      return {
        rect: { top: rect.top, left: rect.left, height: rect.height || 20 },
        regionEl,
        offset: range.startOffset,
      }
    },
    [getSel, findRegion],
  )

  // Keydown — listen for "/" to (potentially) open. We DON'T preventDefault;
  // the "/" lands in the DOM as usual and we measure on the next frame
  // so the caret has actually moved past it.
  useEffect(() => {
    if (!enabled || !shadowRoot) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/') return
      // If the menu is already open, treat the keystroke as more text
      // for the filter — don't re-open.
      if (state) return
      // Quick check that the keystroke is inside an editable region;
      // if not, ignore (e.g. typing in a comment textarea).
      const sel = getSel()
      if (!sel || sel.rangeCount === 0) return
      const earlyRegion = findRegion(sel.getRangeAt(0).startContainer)
      if (!earlyRegion) return
      // SNAPSHOT the region's innerHTML BEFORE the "/" lands. This is
      // our rewind target — on pick we restore the region to this exact
      // state, then apply the chosen block transform. Sidesteps every
      // class of "/Hea leftover" bug because we're not surgically
      // diffing the typed text; we're rolling back to a known-good state.
      const preSlashSnapshot = earlyRegion.innerHTML

      // Defer the measurement so the typed "/" is actually in the DOM
      // by the time we read range.getBoundingClientRect.
      requestAnimationFrame(() => {
        const measured = measureCaret()
        if (!measured) return
        const { rect, regionEl, offset } = measured
        setState({
          regionKey: regionEl.getAttribute('data-editable-region') ?? '',
          caretRect: rect,
          query: '',
          // Offset is the position AFTER "/" was typed; the "/" itself
          // is at offset - 1 within its text node. We track it for the
          // strip step on selection.
          slashAtOffset: Math.max(0, offset - 1),
          preSlashSnapshot,
        })
      })
    }
    shadowRoot.addEventListener('keydown', onKeyDown as EventListener)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown as EventListener)
  }, [shadowRoot, enabled, state, getSel, findRegion, measureCaret])

  // While menu is open, refresh `query` from the typed text and dismiss
  // if the user backspaces past the "/", presses Enter+newline, or
  // navigates to a different region.
  useEffect(() => {
    if (!state || !shadowRoot) return
    const onInput = () => {
      const sel = getSel()
      if (!sel || sel.rangeCount === 0) {
        setState(null)
        return
      }
      const range = sel.getRangeAt(0)
      const regionEl = findRegion(range.startContainer)
      if (!regionEl || regionEl.getAttribute('data-editable-region') !== state.regionKey) {
        setState(null)
        return
      }
      const text = regionEl.textContent ?? ''
      const slashIdx = text.lastIndexOf('/')
      if (slashIdx === -1) {
        setState(null)
        return
      }
      const cursorPos = computeOffsetWithinRegion(regionEl, range)
      // Anything between the slash and the caret is the live query.
      const query = text.slice(slashIdx + 1, cursorPos)
      // Bail on a newline in the query (user pressed Enter while menu
      // open) — let it fall through to the regular Enter behavior.
      if (query.includes('\n')) {
        setState(null)
        return
      }
      setState((prev) => (prev ? { ...prev, query, slashAtOffset: slashIdx } : null))
      // Note: preSlashSnapshot is preserved via the spread.
    }
    shadowRoot.addEventListener('input', onInput)
    return () => shadowRoot.removeEventListener('input', onInput)
  }, [state, shadowRoot, getSel, findRegion])

  // Caller-facing handler for "user picked a block type". Removes the
  // "/query" segment from the region using a Range so inline formatting
  // (<strong>, <em>, links) survives, then hands the cleaned innerHTML
  // to onInsert. Caller persists the cleaned content + inserts the new
  // block.
  const handleSelect = useCallback(
    (type: BlockType) => {
      if (!state || !shadowRoot) return
      const regionEl = shadowRoot.querySelector(
        `[data-editable-region="${CSS.escape(state.regionKey)}"]`,
      ) as HTMLElement | null
      if (!regionEl) {
        setState(null)
        onInsert(state.regionKey, type, {
          regionInnerHtml: '',
          regionIsBlank: true,
        })
        return
      }

      // Snapshot rewind: restore the region to its EXACT state from the
      // moment the user pressed "/". This wipes the typed "/" + filter
      // query AND any browser-default mess (stray <br>, etc.) the
      // contenteditable inserted while the menu was open. No surgical
      // diffing, no edge cases.
      regionEl.innerHTML = state.preSlashSnapshot

      // Trigger an input event so any pending debounced save in
      // ShadowDomViewer (set when the user typed "/query") reschedules
      // with the rewound content. Without this, the stale save fires
      // 500ms later and writes "/heading" back into the row, which
      // then reappears inside the just-converted block. Setting
      // innerHTML directly does NOT fire input — only user typing or
      // composition events do — so we dispatch one explicitly.
      try {
        regionEl.dispatchEvent(new Event('input', { bubbles: true }))
      } catch {
        /* no-op — older browsers without Event constructor; the
           pending save races but the worst case is a stale "/heading"
           reappearing for one keystroke. */
      }

      const cleanedHtml = regionEl.innerHTML
      const isBlank = (regionEl.textContent ?? '').trim() === ''

      setState(null)
      onInsert(state.regionKey, type, {
        regionInnerHtml: cleanedHtml,
        regionIsBlank: isBlank,
      })
    },
    [state, shadowRoot, onInsert],
  )

  return { slashState: state, closeMenu, handleSelect }
}

// Compute the caret's character offset within the region's textContent.
// Browser `range.startOffset` is relative to the start container only;
// we want a global region-wide offset for the live-query tracker.
function computeOffsetWithinRegion(regionEl: HTMLElement, range: Range): number {
  const walker = document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT, null)
  let offset = 0
  let node: Node | null
  while ((node = walker.nextNode())) {
    if (node === range.startContainer) {
      return offset + range.startOffset
    }
    offset += (node.textContent ?? '').length
  }
  // Fallback — caret container wasn't a descendant text node, e.g.
  // in an empty region. Treat as at-end-of-content.
  return offset
}

'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BlockType } from './block-types'

interface SlashState {
  regionKey: string
  caretRect: { top: number; left: number; height: number }
  query: string
}

interface UseSlashTriggerOpts {
  /** Shadow root to attach listeners to. Null until ShadowDomViewer mounts. */
  shadowRoot: ShadowRoot | null
  /** Whether the trigger is active. Disable in read-only mode. */
  enabled: boolean
  /**
   * Called when the user picks a block type from the menu. The hook
   * itself doesn't run the server action — caller does — but it does
   * remove the typed "/" + query from the region first so the new
   * content lands on a clean slate.
   *
   * `regionIsEmpty` reflects whether the region had any content other
   * than the "/" + query; the document-viewer uses this to decide
   * convertRegionType vs insertBlockAfter.
   */
  onInsert: (regionKey: string, type: BlockType, regionIsEmpty: boolean) => void
}

/**
 * Detects the user typing "/" at the start of (or in an empty) editable
 * region inside the shadow root, opens a slash-command popover, tracks
 * the live query as they keep typing, and calls onInsert when they
 * select a block type.
 *
 * Trigger condition (intentionally narrow for v1):
 *   • Region is empty before the "/" (only the trigger char + filter
 *     query inside), OR
 *   • The "/" is at offset 0 of the region (very start).
 * This avoids false positives on URLs, dates, fractions, etc. mid-text.
 *
 * The hook returns the active SlashState (null when no menu open) +
 * setSlashState for parent-driven dismissal. Parent renders
 * <SlashCommandMenu /> when state is non-null.
 *
 * Why a hook (not just baked into ShadowDomViewer): keeps the editing
 * surface area testable on its own and makes it easy to disable for
 * docs the user marked read-only.
 */
export function useSlashTrigger({
  shadowRoot,
  enabled,
  onInsert,
}: UseSlashTriggerOpts) {
  const [state, setState] = useState<SlashState | null>(null)

  const closeMenu = useCallback(() => setState(null), [])

  // Compute the caret rect + the active region's HTMLElement. Returns
  // null if the selection isn't inside an [data-editable-region].
  const readSelection = useCallback(():
    | { regionEl: HTMLElement; caretRect: DOMRect; rangeOffset: number }
    | null => {
    if (!shadowRoot) return null
    // shadowRoot.getSelection is Chrome-only; document.getSelection is
    // the fallback for Firefox/Safari. Both return the same Selection
    // shape for our purposes.
    const sel =
      (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
      window.getSelection()
    if (!sel || sel.rangeCount === 0) return null
    const range = sel.getRangeAt(0)
    if (!range.collapsed) return null
    let node: Node | null = range.startContainer
    while (node && node !== shadowRoot) {
      if (
        node.nodeType === 1 &&
        (node as HTMLElement).hasAttribute?.('data-editable-region')
      ) {
        // We have the region. Now compute caret rect via a synthetic
        // zero-width range — collapsed range's getBoundingClientRect
        // returns 0,0,0,0 in some browsers, so we expand it by 1 char
        // when possible to get a reliable rect.
        const rect = range.getBoundingClientRect()
        if (rect.width === 0 && rect.height === 0 && range.startContainer.nodeType === 3) {
          // Empty rect — try the parent element's rect as a fallback.
          const parentRect = (node as HTMLElement).getBoundingClientRect()
          return {
            regionEl: node as HTMLElement,
            caretRect: parentRect,
            rangeOffset: range.startOffset,
          }
        }
        return {
          regionEl: node as HTMLElement,
          caretRect: rect,
          rangeOffset: range.startOffset,
        }
      }
      node = node.parentNode
    }
    return null
  }, [shadowRoot])

  // Keydown — listen for "/" to open + escape/arrow handling delegated to
  // BlockTypePicker which is already wired at document level.
  useEffect(() => {
    if (!enabled || !shadowRoot) return
    const onKeyDown = (e: KeyboardEvent) => {
      // We only intercept "/". Everything else passes through.
      if (e.key !== '/') return
      // If a slash menu is already open, let the user type "/" as part
      // of the query (rare).
      if (state) return
      const sel = readSelection()
      if (!sel) return
      const { regionEl, caretRect, rangeOffset } = sel
      const text = regionEl.textContent ?? ''
      // Trigger only when the region is empty OR caret is at offset 0.
      // (We check rangeOffset against the start container length too —
      // for empty regions startOffset is 0 and textContent is "".)
      const isEmpty = text.trim().length === 0
      const atStart = rangeOffset === 0
      if (!isEmpty && !atStart) return
      // Don't preventDefault — we WANT the "/" to land in the DOM so the
      // user sees it as they type the filter (Notion-style). The query
      // tracker below subtracts it back when they pick a type.
      setState({
        regionKey: regionEl.getAttribute('data-editable-region') ?? '',
        caretRect: {
          top: caretRect.top,
          left: caretRect.left,
          height: caretRect.height || 20,
        },
        query: '',
      })
    }
    shadowRoot.addEventListener('keydown', onKeyDown)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown)
  }, [shadowRoot, enabled, state, readSelection])

  // While the menu is open, listen for input on the shadow root and
  // refresh `query` to whatever's between the "/" and the caret. Close
  // if the "/" gets deleted.
  useEffect(() => {
    if (!state || !shadowRoot) return
    const onInput = () => {
      const sel = readSelection()
      if (!sel || sel.regionEl.getAttribute('data-editable-region') !== state.regionKey) {
        setState(null)
        return
      }
      const text = sel.regionEl.textContent ?? ''
      const slashIdx = text.lastIndexOf('/')
      if (slashIdx === -1) {
        setState(null)
        return
      }
      const query = text.slice(slashIdx + 1, sel.rangeOffset)
      // Stop the menu if the user backspaces past the "/" or types a
      // space-newline-space pattern that's clearly not a slash command.
      if (query.includes('\n')) {
        setState(null)
        return
      }
      setState((prev) => (prev ? { ...prev, query } : null))
    }
    shadowRoot.addEventListener('input', onInput)
    return () => shadowRoot.removeEventListener('input', onInput)
  }, [state, shadowRoot, readSelection])

  // Caller-facing handler for "user picked a block type". Strips the
  // typed "/" + query from the region's DOM and fires onInsert.
  const handleSelect = useCallback(
    (type: BlockType) => {
      if (!state || !shadowRoot) return
      const regionEl = shadowRoot.querySelector(
        `[data-editable-region="${CSS.escape(state.regionKey)}"]`,
      ) as HTMLElement | null
      // Strip the typed "/" + query so we don't leave junk in the region.
      // We use innerText (not innerHTML) — the user only typed plain text
      // for the slash command; preserving formatting from before isn't a
      // concern because we trigger on empty/start.
      const text = regionEl?.textContent ?? ''
      const slashIdx = text.lastIndexOf('/')
      const wasEmpty = text.trim() === '/' + state.query
      if (regionEl && slashIdx !== -1) {
        // For wasEmpty case we'll let the convertRegionType call clear it
        // server-side; just clear the visible text now so there's no flash.
        if (wasEmpty) {
          regionEl.textContent = ''
        } else {
          // Mid-text trigger (rare in v1 since we gate on empty/start
          // anyway, but defensive): remove just the "/query" segment.
          regionEl.textContent =
            text.slice(0, slashIdx) + text.slice(slashIdx + 1 + state.query.length)
        }
      }
      setState(null)
      onInsert(state.regionKey, type, wasEmpty)
    },
    [state, shadowRoot, onInsert],
  )

  return { slashState: state, closeMenu, handleSelect }
}

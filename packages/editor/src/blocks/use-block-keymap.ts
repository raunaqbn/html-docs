'use client'

import { useEffect } from 'react'

interface UseBlockKeymapOpts {
  shadowRoot: ShadowRoot | null
  enabled: boolean
  /**
   * Called when the user presses Enter inside an editable region of
   * one of the configured "split-on-enter" tags. The handler is
   * responsible for:
   *   1. Saving the head HTML (text before caret) into the current region
   *   2. Inserting a sibling region with the tail HTML below
   *   3. Focusing the new region
   *
   * Splits are debounced via the action result reaching back through
   * reloadDoc, so we don't try to optimistically restructure the DOM
   * here — that's a notorious cross-browser bug magnet.
   */
  onSplit: (
    regionKey: string,
    parts: { headHtml: string; tailHtml: string },
  ) => void | Promise<void>
  /**
   * Called when the user presses Backspace inside an EMPTY editable
   * region. Caller deletes the region server-side. Skipped for the
   * very first region in the doc (so we don't end up with zero
   * editable surface). Non-empty Backspaces fall through to the
   * browser default — proper "merge with previous block" Backspace
   * behavior is more complex and queued for PR3.
   */
  onDeleteEmptyBlock: (regionKey: string) => void | Promise<void>
  /**
   * Called when the user presses Enter inside an EMPTY <li>, empty
   * blockquote, or empty todo. Notion behavior: exit the
   * list/quote/todo and continue as a regular paragraph below. Caller
   * converts the region to text so the surrounding wrapper unwraps
   * cleanly and the user keeps typing.
   */
  onExitListOnEnter: (regionKey: string) => void | Promise<void>
  /**
   * Called when the user presses Tab / Shift+Tab inside an indentable
   * region (li, todo). Caller persists indent level via setRegionIndent.
   */
  onIndent?: (regionKey: string, direction: 'in' | 'out') => void | Promise<void>
  /**
   * Called when the user presses Enter on a blank trailing line inside a
   * code block (<pre>) — Notion behavior: exit the code block and continue
   * as a regular paragraph below. `trimmedContent` is the code block's inner
   * HTML with the triggering blank line removed, so the caller can persist
   * it before inserting + focusing the new paragraph.
   */
  onExitCodeOnEnter?: (
    regionKey: string,
    trimmedContent: string,
  ) => void | Promise<void>
}

// Tags that get smart-Enter (split-into-sibling) behavior. Anything in
// here triggers our splitRegion path on Enter; anything else falls
// through to browser-default contenteditable (which inserts <br>/<div>
// inside the same region — the failure mode the user kept hitting).
//
// Heading split → splitRegion server-side downgrades to <p> (Notion
// behavior); blockquote split → also downgrades to <p>; paragraph
// split → another <p>; li → another li; todo (div.todo) → another todo.
const SPLIT_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'LI',
])

/**
 * Intercept Enter inside list items and route it through splitRegion
 * (passed in as `onSplit`) so the user gets a fresh sibling <li>
 * instead of the browser's default <br>-or-<div>-inside-the-current-li
 * mess.
 *
 * The hook attaches a single keydown listener on the shadow root and
 * filters by ancestor tag — cheap, no per-region wiring required.
 */
export function useBlockKeymap({
  shadowRoot,
  enabled,
  onSplit,
  onDeleteEmptyBlock,
  onExitListOnEnter,
  onIndent,
  onExitCodeOnEnter,
}: UseBlockKeymapOpts) {
  useEffect(() => {
    if (!enabled || !shadowRoot) return

    // Find the nearest [data-editable-region] ancestor for a node.
    const findRegion = (node: Node | null): HTMLElement | null => {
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
    }

    const isTodo = (el: HTMLElement | null): boolean =>
      !!el && el.tagName === 'DIV' && el.classList.contains('todo')

    const isExitOnEmpty = (el: HTMLElement): boolean =>
      el.tagName === 'LI' || el.tagName === 'BLOCKQUOTE' || isTodo(el)

    const handleEnter = (e: KeyboardEvent, range: Range) => {
      // Shift+Enter is the canonical "soft line break" — browser inserts <br>.
      if (e.shiftKey) return

      // Walk up to find the nearest split-eligible block + region.
      let node: Node | null = range.startContainer
      let splitEl: HTMLElement | null = null
      let regionEl: HTMLElement | null = null
      while (node && node !== shadowRoot) {
        if (node.nodeType === 1) {
          const el = node as HTMLElement
          if (!splitEl && (SPLIT_TAGS.has(el.tagName) || isTodo(el))) splitEl = el
          if (!regionEl && el.hasAttribute('data-editable-region')) regionEl = el
          if (splitEl && regionEl) break
        }
        node = node.parentNode
      }

      // Code block (<pre>): Enter inserts a newline like any editor; pressing
      // Enter again on a blank trailing line exits the code block and starts
      // a paragraph below (Notion behavior). <pre> isn't a SPLIT_TAG, so
      // without this it would just accumulate newlines forever.
      if (regionEl && regionEl.tagName === 'PRE') {
        const after = htmlAfterCaret(regionEl, range).replace(/<[^>]+>/g, '')
        const full = regionEl.textContent ?? ''
        const caretAtEnd = after.length === 0
        if (caretAtEnd && /\n[ \t]*$/.test(full)) {
          e.preventDefault()
          e.stopPropagation()
          // Drop the triggering blank line from the live code text.
          const codeEl =
            (regionEl.querySelector('code') as HTMLElement | null) ?? regionEl
          codeEl.textContent = (codeEl.textContent ?? '').replace(
            /[\r\n]+[ \t]*$/,
            '',
          )
          const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
          void onExitCodeOnEnter?.(regionKey, regionEl.innerHTML)
        }
        // Either way, never run the split path for code blocks.
        return
      }

      if (!splitEl || !regionEl || splitEl !== regionEl) return

      // Notion behavior: empty li / blockquote / todo + Enter exits to
      // a paragraph. Server-side convertRegionType will unwrap the
      // surrounding <ul>/<ol>/quote styling.
      if (isExitOnEmpty(regionEl)) {
        const text = (regionEl.textContent ?? '').trim()
        if (text === '') {
          e.preventDefault()
          e.stopPropagation()
          const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
          void onExitListOnEnter(regionKey)
          return
        }
      }

      e.preventDefault()
      e.stopPropagation()

      const headHtml = htmlBeforeCaret(regionEl, range)
      const tailHtml = htmlAfterCaret(regionEl, range)

      // Sanity: if both head and tail are empty but the region has
      // visible content, the caret extraction failed. Abort and let
      // the browser handle Enter as a default <br> rather than risk
      // losing text.
      const regionText = (regionEl.textContent ?? '').trim()
      const headText = headHtml.replace(/<[^>]+>/g, '').trim()
      const tailText = tailHtml.replace(/<[^>]+>/g, '').trim()
      if (regionText.length > 0 && headText.length === 0 && tailText.length === 0) {
        // Can't compute split safely — unstick by reverting the
        // preventDefault so the browser inserts a default line break.
        // (We already called preventDefault above, so we can't truly
        // "undo" it — but returning without calling onSplit means no
        // data-losing split happens. The downside is the Enter is
        // swallowed, but that's better than wiping text.)
        return
      }

      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      void onSplit(regionKey, { headHtml, tailHtml })
    }

    const handleBackspace = (e: KeyboardEvent, range: Range) => {
      // Only act when the selection is collapsed at the very start of
      // an editable region — otherwise Backspace deletes one character
      // (browser default).
      if (!range.collapsed) return

      const regionEl = findRegion(range.startContainer)
      if (!regionEl) return

      // Caret must be at offset 0 of the FIRST text node in the region
      // (or the region itself when it's truly empty). If there's any
      // text or other content before the caret, fall through.
      if (!isCaretAtRegionStart(regionEl, range)) return

      // Region must be effectively empty for v1 delete-on-backspace
      // (no text content). Non-empty caret-at-start would need the
      // mergeRegionWithPrevious server action — queued for PR3.
      const text = (regionEl.textContent ?? '').trim()
      if (text !== '') return

      // Don't delete the only / first remaining region in the doc; the
      // user would end up with no editable surface to type in. We
      // approximate "first region" by checking if there's any earlier
      // region in the shadow root.
      const firstRegion = shadowRoot.querySelector('[data-editable-region]')
      if (firstRegion === regionEl) return

      e.preventDefault()
      e.stopPropagation()
      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      void onDeleteEmptyBlock(regionKey)
    }

    const handleArrow = (e: KeyboardEvent, range: Range) => {
      // Only arrow up/down between blocks. Left/right stay default.
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return

      const regionEl = findRegion(range.startContainer)
      const debug = (...args: unknown[]) =>
        // eslint-disable-next-line no-console
        console.log('[arrow-nav]', e.key, ...args)
      if (!regionEl) {
        debug('no region found for caret container', range.startContainer)
        return
      }

      const direction = e.key === 'ArrowUp' ? 'up' : 'down'
      // Always hop to the next NAVIGABLE region. Skip dividers (HR)
      // and embeds (IFRAME) — these are void/non-text regions and
      // landing the caret on them makes it visually disappear (HR has
      // no content for the cursor to render against).
      //
      // We don't gate on caret-edge detection (range.getBoundingClientRect)
      // because empty/zero-width selections return unreliable rects;
      // Notion-style blocks are single-line anyway and Home/End/Left/
      // Right cover intra-block nav.
      const all = Array.from(
        shadowRoot.querySelectorAll('[data-editable-region]'),
      ) as HTMLElement[]
      const navigable = all.filter((el) => isNavigable(el))
      const idx = navigable.indexOf(regionEl)
      // If the caret was sitting on a non-navigable region (shouldn't
      // happen now that HR has contenteditable=false, but defensive),
      // fall through to default browser nav.
      if (idx === -1) {
        debug('current region is non-navigable; passing through')
        return
      }
      const target = direction === 'up' ? navigable[idx - 1] : navigable[idx + 1]
      if (!target) {
        debug(
          'no sibling navigable region',
          direction,
          'idx',
          idx,
          'of',
          navigable.length,
        )
        return
      }
      debug('hopping from', regionEl.getAttribute('data-editable-region'), 'to', target.getAttribute('data-editable-region'))

      e.preventDefault()
      e.stopPropagation()
      focusRegionAtEdge(shadowRoot, target, direction === 'up' ? 'end' : 'start')
    }

    const handleTab = (e: KeyboardEvent, range: Range) => {
      const regionEl = findRegion(range.startContainer)
      if (!regionEl) return
      // Only indent for li / todo. Other blocks fall through (Tab will
      // do its native browser thing — focus jump, etc.).
      const indentable =
        regionEl.tagName === 'LI' || isTodo(regionEl)
      if (!indentable) return

      e.preventDefault()
      e.stopPropagation()
      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      const dir = e.shiftKey ? 'out' : 'in'
      void onIndent?.(regionKey, dir)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== 'Enter' &&
        e.key !== 'Backspace' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'Tab'
      ) return
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      if (e.key === 'Enter') handleEnter(e, range)
      else if (e.key === 'Backspace') handleBackspace(e, range)
      else if (e.key === 'Tab') handleTab(e, range)
      else handleArrow(e, range)
    }

    shadowRoot.addEventListener('keydown', onKeyDown as EventListener)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown as EventListener)
  }, [shadowRoot, enabled, onSplit, onDeleteEmptyBlock, onExitListOnEnter, onIndent, onExitCodeOnEnter])
}

// Whether arrow nav / backspace-prev should consider this region as
// a stop. HR (divider) and IFRAME (embed) are void / sandboxed —
// landing the caret there makes it visually disappear. The block menu
// can still target them via region key for delete/move; nav just
// hops over them.
export function isNavigable(el: HTMLElement): boolean {
  const tag = el.tagName
  if (tag === 'HR') return false
  if (tag === 'IFRAME') return false
  return true
}

// True when the caret is at the very start of the region's content —
// i.e. there's no text or non-empty element before it. Walks the
// region's nodes in order and stops at the caret container.
function isCaretAtRegionStart(regionEl: HTMLElement, range: Range): boolean {
  // Easy case: the caret is in the region itself at offset 0.
  if (range.startContainer === regionEl && range.startOffset === 0) return true

  // Walk text nodes from the start of the region. If we encounter any
  // non-empty text before reaching the caret, the caret isn't at start.
  const walker = document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT, null)
  let node: Node | null
  while ((node = walker.nextNode())) {
    if (node === range.startContainer) {
      return range.startOffset === 0
    }
    if ((node.textContent ?? '').length > 0) return false
  }
  // Caret container wasn't a descendant text node we could walk to —
  // fall back to "treat as not at start" so we don't accidentally
  // delete something the user didn't intend.
  return false
}

// Decide whether the caret is on the first (up) or last (down) visual
// line of the region. We compare the caret's bounding rect against the
// region's. With ~3-5px slack to absorb baseline / line-box differences.
function isCaretOnEdge(
  regionEl: HTMLElement,
  range: Range,
  direction: 'up' | 'down',
): boolean {
  let caretRect = range.getBoundingClientRect()
  // Empty/zero-width selections sometimes return 0,0,0,0 — fall back
  // to inserting a temp marker, measuring, removing.
  if (caretRect.width === 0 && caretRect.height === 0) {
    const marker = document.createElement('span')
    marker.textContent = '​' // zero-width space
    try {
      range.insertNode(marker)
      caretRect = marker.getBoundingClientRect()
    } catch {
      caretRect = regionEl.getBoundingClientRect()
    }
    marker.parentNode?.removeChild(marker)
  }
  const regionRect = regionEl.getBoundingClientRect()
  const SLACK = 4
  if (direction === 'up') {
    return caretRect.top - regionRect.top <= SLACK
  }
  return regionRect.bottom - caretRect.bottom <= SLACK
}

// Focus a region and put the caret at its visual start or end. For
// todo blocks the editable surface is the inner <span>, not the
// wrapping <div> — the input checkbox isn't a text container.
function focusRegionAtEdge(
  shadowRoot: ShadowRoot,
  regionEl: HTMLElement,
  edge: 'start' | 'end',
) {
  // For todo blocks we want the caret in the trailing <span>, not at
  // offset 0 (which sits before the checkbox).
  let target: Node = regionEl
  let isTodoEdit = false
  if (regionEl.tagName === 'DIV' && regionEl.classList.contains('todo')) {
    const span = regionEl.querySelector('span')
    if (span) {
      target = span
      isTodoEdit = true
    }
  }

  const range = document.createRange()
  if (isTodoEdit) {
    range.selectNodeContents(target)
  } else {
    range.selectNodeContents(target)
  }
  range.collapse(edge === 'start')
  const sel =
    (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
    window.getSelection()
  if (sel) {
    sel.removeAllRanges()
    sel.addRange(range)
  }
  ;(regionEl as HTMLElement).focus({ preventScroll: false })
}

// Serialize the part of `regionEl` BEFORE the caret as innerHTML.
// Uses a Range from the start of the region to the caret. If the Range
// API throws or the caret container isn't a descendant of regionEl
// (race condition with rebuilds), returns the FULL region innerHTML so
// we never accidentally lose user text in a downstream split.
function htmlBeforeCaret(regionEl: HTMLElement, caret: Range): string {
  // Defensive: caret container not under regionEl → can't compute split
  // safely. Return the whole region so the split is a no-op (everything
  // becomes the head; tail is empty).
  if (!regionEl.contains(caret.startContainer) && caret.startContainer !== regionEl) {
    return regionEl.innerHTML
  }
  const range = document.createRange()
  range.setStart(regionEl, 0)
  try {
    range.setEnd(caret.startContainer, caret.startOffset)
  } catch {
    return regionEl.innerHTML
  }
  return rangeToHtml(range)
}

function htmlAfterCaret(regionEl: HTMLElement, caret: Range): string {
  if (!regionEl.contains(caret.endContainer) && caret.endContainer !== regionEl) {
    return ''
  }
  const range = document.createRange()
  try {
    range.setStart(caret.endContainer, caret.endOffset)
  } catch {
    return ''
  }
  range.setEndAfter(regionEl)
  const temp = range.cloneContents()
  const wrap = document.createElement('div')
  wrap.appendChild(temp)
  const firstChild = wrap.firstElementChild
  if (
    firstChild &&
    wrap.children.length === 1 &&
    firstChild.tagName === regionEl.tagName
  ) {
    return firstChild.innerHTML
  }
  return wrap.innerHTML
}

function rangeToHtml(range: Range): string {
  const fragment = range.cloneContents()
  const wrap = document.createElement('div')
  wrap.appendChild(fragment)
  return wrap.innerHTML
}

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
   * Called when the user presses Enter inside an EMPTY <li>. Notion
   * behavior: exit the list and continue as a regular paragraph below.
   * Caller converts the region from li → text (paragraph) so the
   * surrounding ul/ol unwraps cleanly and the user keeps typing.
   */
  onExitListOnEnter: (regionKey: string) => void | Promise<void>
}

// Tags that get smart-Enter (split-into-sibling) behavior. Anything in
// here triggers our splitRegion path on Enter; anything else falls
// through to browser-default contenteditable (which inserts <br>/<div>
// inside the same region — the failure mode the user kept hitting).
//
// Heading split → splitRegion server-side downgrades to <p> (Notion
// behavior); paragraph split → another <p>; blockquote → another
// blockquote; li → another li.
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
          if (!splitEl && SPLIT_TAGS.has(el.tagName)) splitEl = el
          if (!regionEl && el.hasAttribute('data-editable-region')) regionEl = el
          if (splitEl && regionEl) break
        }
        node = node.parentNode
      }

      if (!splitEl || !regionEl || splitEl !== regionEl) return

      // Notion behavior: empty <li> + Enter exits the list. Convert
      // the region to a paragraph instead of splitting into another
      // empty <li>. Server-side convertRegionType will unwrap the
      // surrounding <ul>/<ol>.
      if (regionEl.tagName === 'LI') {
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'Backspace') return
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      if (e.key === 'Enter') handleEnter(e, range)
      else handleBackspace(e, range)
    }

    shadowRoot.addEventListener('keydown', onKeyDown)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown)
  }, [shadowRoot, enabled, onSplit, onDeleteEmptyBlock])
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

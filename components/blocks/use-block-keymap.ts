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
}

// Tags that get smart-Enter (split-into-sibling) behavior. Headings and
// paragraphs intentionally use browser-default Enter for now because
// proper split-on-enter in a heading creates a paragraph below — that
// wiring lives in splitRegion server-side already, but the in-DOM
// transition is jankier than for list items, so v1 only ships the
// list cases. Other block types follow in a future PR.
const SPLIT_TAGS = new Set(['LI'])

/**
 * Intercept Enter inside list items and route it through splitRegion
 * (passed in as `onSplit`) so the user gets a fresh sibling <li>
 * instead of the browser's default <br>-or-<div>-inside-the-current-li
 * mess.
 *
 * The hook attaches a single keydown listener on the shadow root and
 * filters by ancestor tag — cheap, no per-region wiring required.
 */
export function useBlockKeymap({ shadowRoot, enabled, onSplit }: UseBlockKeymapOpts) {
  useEffect(() => {
    if (!enabled || !shadowRoot) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      // Shift+Enter is the canonical "soft line break" — let the
      // browser insert a <br>.
      if (e.shiftKey) return

      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)

      // Walk up to find:
      //  - the nearest split-eligible block (e.g. <li>)
      //  - the enclosing data-editable-region (so we have a region key)
      let node: Node | null = range.startContainer
      let splitEl: HTMLElement | null = null
      let regionEl: HTMLElement | null = null
      while (node && node !== shadowRoot) {
        if (node.nodeType === 1) {
          const el = node as HTMLElement
          if (!splitEl && SPLIT_TAGS.has(el.tagName)) splitEl = el
          if (!regionEl && el.hasAttribute('data-editable-region')) {
            regionEl = el
          }
          // Once we have both, stop walking — saves time in deep DOM.
          if (splitEl && regionEl) break
        }
        node = node.parentNode
      }

      // Only intercept when both conditions hold: we're in a split-
      // eligible tag AND the same element (or one inside it) is a
      // region. Imported docs sometimes have <li>s without a region
      // attribute (parser may have skipped); fall through to browser
      // default for those so we don't break existing behavior.
      if (!splitEl || !regionEl || splitEl !== regionEl) return

      e.preventDefault()
      e.stopPropagation()

      // Split point: capture the HTML before the caret (head) and
      // after (tail). For the empty-li case (user presses Enter on
      // an empty bullet) both are empty — that's a signal to the
      // server-side splitRegion to drop the user out of the list,
      // but for v1 we just pass empty strings and let the action
      // create another empty <li>.
      const headHtml = htmlBeforeCaret(regionEl, range)
      const tailHtml = htmlAfterCaret(regionEl, range)

      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      void onSplit(regionKey, { headHtml, tailHtml })
    }

    shadowRoot.addEventListener('keydown', onKeyDown)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown)
  }, [shadowRoot, enabled, onSplit])
}

// Serialize the part of `regionEl` BEFORE the caret as innerHTML.
// Uses a Range from the start of the region to the caret, then
// extracts a fragment + reads its HTML.
function htmlBeforeCaret(regionEl: HTMLElement, caret: Range): string {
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
  const range = document.createRange()
  try {
    range.setStart(caret.endContainer, caret.endOffset)
  } catch {
    return ''
  }
  range.setEndAfter(regionEl)
  // Range.selectNodeContents is what we'd want but we don't have a
  // single node — use a temporary container to extract.
  const temp = range.cloneContents()
  // The cloned fragment includes the regionEl's closing boundary if
  // it was a partial selection of the regionEl itself; strip the
  // outer-most element if it matches the regionEl's tag.
  const wrap = document.createElement('div')
  wrap.appendChild(temp)
  // If the wrap's first child is the same tag as regionEl (and is
  // the only child), unwrap one level so we don't double-nest <li>
  // inside a synthetic <li>.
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

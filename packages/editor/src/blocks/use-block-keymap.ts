'use client'

import { useEffect } from 'react'
import type { BlockTypeId } from './block-types'
import { matchMarkdownBlockShortcut } from '../runtime/markdown-shortcuts'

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
  /** Merge a non-empty block into its previous compatible block. */
  onMergeWithPrevious?: (
    regionKey: string,
    currentContent: string,
  ) => void | Promise<void>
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
  onMarkdownTransform?: (
    regionKey: string,
    blockTypeId: BlockTypeId,
    markerHtml: string,
  ) => void | Promise<void>
}

// Tags that get smart-Enter (split-into-sibling) behavior. Anything in
// here triggers our splitRegion path on Enter; anything else falls
// through to browser-default contenteditable (which inserts <br>/<div>
// inside the same region — the failure mode the user kept hitting).
//
// A heading split after visible content continues as <p>; at offset zero the
// blank head becomes <p> and the moved text keeps its heading level.
// Blockquote → <p>; paragraph → another <p>; li → another li; todo
// (div.todo) → another todo.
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
  onMergeWithPrevious,
  onExitListOnEnter,
  onIndent,
  onExitCodeOnEnter,
  onMarkdownTransform,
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

    const regionAtBoundary = (container: Node, offset: number): HTMLElement | null => {
      if (container.nodeType !== Node.ELEMENT_NODE) return null
      const children = container.childNodes
      const next = children[offset] ?? null
      const previous = children[offset - 1] ?? null
      const firstRegionIn = (node: Node | null): HTMLElement | null => {
        if (!node) return null
        const direct = findRegion(node)
        if (direct) return direct
        if (node.nodeType !== Node.ELEMENT_NODE) return null
        return (node as Element).querySelector?.('[data-editable-region]') as HTMLElement | null
      }
      const lastRegionIn = (node: Node | null): HTMLElement | null => {
        if (!node) return null
        const direct = findRegion(node)
        if (direct) return direct
        if (node.nodeType !== Node.ELEMENT_NODE) return null
        const matches = (node as Element).querySelectorAll?.('[data-editable-region]')
        return (matches?.[matches.length - 1] as HTMLElement | undefined) ?? null
      }
      return firstRegionIn(next) ?? lastRegionIn(previous)
    }

    const isTodo = (el: HTMLElement | null): boolean =>
      !!el && el.tagName === 'DIV' && el.classList.contains('todo')

    const isExitOnEmpty = (el: HTMLElement): boolean =>
      el.tagName === 'LI' || el.tagName === 'BLOCKQUOTE' || isTodo(el)

    const handleEnter = (e: KeyboardEvent, range: Range) => {
      // Shift+Enter is the canonical "soft line break" — browser inserts <br>.
      if (e.shiftKey) return

      // With the shared contenteditable host, Chrome can report a collapsed
      // caret at the host/list boundary instead of inside the focused <li>.
      // The key event still carries the real editable region in its composed
      // path. Recover it and move a cloned range to the matching edge so Enter
      // never falls through to Chrome's destructive native list rewrite.
      const eventRegion = e
        .composedPath()
        .map((entry) => (entry instanceof Node ? findRegion(entry) : null))
        .find((entry): entry is HTMLElement => entry !== null) ?? null
      const resolvedRegion =
        findRegion(range.startContainer) ??
        eventRegion ??
        regionAtBoundary(range.startContainer, range.startOffset)
      const workingRange = resolvedRegion
        ? normalizeRangeToRegion(range, resolvedRegion)
        : range

      // Walk up to find the nearest split-eligible block + region.
      let node: Node | null = workingRange.startContainer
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
        const after = htmlAfterCaret(regionEl, workingRange).replace(/<[^>]+>/g, '')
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

      // Compute the split BEFORE preventing default. A failed or ambiguous
      // extraction must never commit a lossy custom split. Most blocks can
      // fall back to native Enter; list items are blocked instead because
      // native Enter under the shared editing host can erase the item.
      const headHtml = htmlBeforeCaret(regionEl, workingRange)
      const tailHtml = htmlAfterCaret(regionEl, workingRange)

      const regionTextRaw = regionEl.textContent ?? ''
      const headTextRaw = textFromHtmlFragment(headHtml, regionEl.ownerDocument)
      const tailTextRaw = textFromHtmlFragment(tailHtml, regionEl.ownerDocument)

      // Both head and tail empty while the region has content → extraction
      // definitely failed. Let the browser handle Enter natively.
      if (
        regionTextRaw.trim().length > 0 &&
        headTextRaw.trim().length === 0 &&
        tailTextRaw.trim().length === 0
      ) {
        if (regionEl.tagName === 'LI') {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }

      // Reconstruction check (collapsed caret only): head + tail must
      // equal the region's text, ignoring whitespace. If the pieces don't
      // add up the split would drop or duplicate text, so bail to native
      // Enter. (A non-collapsed selection intentionally drops the selected
      // text on Enter, so we skip the check there and keep prior behavior.)
      const norm = (s: string) => s.replace(/\s+/g, '')
      if (
        workingRange.collapsed &&
        norm(headTextRaw + tailTextRaw) !== norm(regionTextRaw)
      ) {
        // Native Enter is not lossless for a list item under the shared
        // editing host: Chrome may replace the whole item with an empty one.
        // Preserve the content and make this keystroke a no-op instead.
        if (regionEl.tagName === 'LI') {
          e.preventDefault()
          e.stopPropagation()
        }
        return
      }

      e.preventDefault()
      e.stopPropagation()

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

      const text = (regionEl.textContent ?? '').trim()

      // Don't delete the only / first remaining region in the doc; the
      // user would end up with no editable surface to type in. We
      // approximate "first region" by checking if there's any earlier
      // region in the shadow root.
      const firstRegion = shadowRoot.querySelector('[data-editable-region]')
      if (firstRegion === regionEl) return

      e.preventDefault()
      e.stopPropagation()
      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      if (text === '') void onDeleteEmptyBlock(regionKey)
      else void onMergeWithPrevious?.(regionKey, regionEl.innerHTML)
    }

    const handleArrow = (e: KeyboardEvent, range: Range) => {
      // Only arrow up/down between blocks. Left/right stay default.
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
      if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return

      const regionEl = findRegion(range.startContainer)
      if (!regionEl) return

      const direction = e.key === 'ArrowUp' ? 'up' : 'down'

      // CRITICAL: only cross into the adjacent block when the caret is
      // actually on the first (Up) / last (Down) visual line of the
      // current block. Otherwise let the browser move the caret to the
      // previous/next visual LINE within this same block. Blocks are
      // frequently multi-line (imported HTML, wrapped paragraphs), so
      // unconditionally hopping blocks is the "cursor jumps to another
      // block" bug. Left/Right/Home/End still cover intra-line nav.
      if (!isCaretOnEdge(regionEl, range, direction)) {
        return // not on the edge line — browser handles line-level move
      }

      // Skip dividers (HR) and embeds (IFRAME) — void/non-text regions
      // where landing the caret makes it visually disappear.
      const all = Array.from(
        shadowRoot.querySelectorAll('[data-editable-region]'),
      ) as HTMLElement[]
      const navigable = all.filter((el) => isNavigable(el))
      const idx = navigable.indexOf(regionEl)
      // If the caret was sitting on a non-navigable region (shouldn't
      // happen now that HR has contenteditable=false, but defensive),
      // fall through to default browser nav.
      if (idx === -1) return
      const target = direction === 'up' ? navigable[idx - 1] : navigable[idx + 1]
      if (!target) return // no adjacent block — let the browser no-op

      e.preventDefault()
      e.stopPropagation()

      // Preserve the horizontal column when crossing blocks — land the
      // caret at the x-position the user was at, on the target block's
      // nearest line (its bottom line when going up, its top line when
      // going down). This matches Notion / native contenteditable and
      // stops the caret from snapping to the block's start/end. Falls
      // back to the block edge if the point-based hit test fails.
      const caretX = caretClientX(range)
      if (caretX == null || !focusRegionAtX(shadowRoot, target, direction, caretX)) {
        focusRegionAtEdge(shadowRoot, target, direction === 'up' ? 'end' : 'start')
      }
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

    const handleSpace = (e: KeyboardEvent, range: Range) => {
      if (!range.collapsed || e.metaKey || e.ctrlKey || e.altKey) return
      const regionEl = findRegion(range.startContainer)
      if (!regionEl || regionEl.tagName !== 'P') return
      const before = range.cloneRange()
      before.selectNodeContents(regionEl)
      before.setEnd(range.startContainer, range.startOffset)
      const marker = before.toString()
      if (marker !== (regionEl.textContent ?? '')) return
      const blockTypeId = matchMarkdownBlockShortcut(marker)
      if (!blockTypeId) return
      e.preventDefault()
      e.stopPropagation()
      const markerHtml = regionEl.innerHTML
      regionEl.innerHTML = ''
      const regionKey = regionEl.getAttribute('data-editable-region') ?? ''
      void onMarkdownTransform?.(regionKey, blockTypeId, markerHtml)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== 'Enter' &&
        e.key !== 'Backspace' &&
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'Tab' &&
        e.key !== ' '
      ) return
      const sel =
        (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
        window.getSelection()
      if (!sel || sel.rangeCount === 0) return
      const range = sel.getRangeAt(0)
      if (e.key === 'Enter') handleEnter(e, range)
      else if (e.key === 'Backspace') handleBackspace(e, range)
      else if (e.key === 'Tab') handleTab(e, range)
      else if (e.key === ' ') handleSpace(e, range)
      else handleArrow(e, range)
    }

    shadowRoot.addEventListener('keydown', onKeyDown as EventListener)
    return () => shadowRoot.removeEventListener('keydown', onKeyDown as EventListener)
  }, [shadowRoot, enabled, onSplit, onDeleteEmptyBlock, onMergeWithPrevious, onExitListOnEnter, onIndent, onExitCodeOnEnter, onMarkdownTransform])
}

/**
 * Read the rendered text of an HTML fragment. A regex-only tag strip leaves
 * entities such as `&nbsp;` encoded, while HTMLElement.textContent contains
 * their decoded characters. Smart Enter compares the two to detect lossy
 * caret extraction, so both sides must use the same rendered representation.
 */
export function textFromHtmlFragment(
  html: string,
  ownerDocument: Document,
): string {
  const template = ownerDocument.createElement('template')
  template.innerHTML = html
  return template.content.textContent ?? ''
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
  if (el.getAttribute('data-html-block') === 'true') return false
  return true
}

/**
 * Chrome occasionally exposes a collapsed caret at an ancestor editing-host
 * boundary even though the keyboard event came from a nested editable block.
 * Convert that boundary back into an equivalent caret at the start/end of the
 * resolved region. A range that is already inside the region is returned as-is.
 */
export function normalizeRangeToRegion(
  range: Range,
  regionEl: HTMLElement,
): Range {
  if (
    regionEl.contains(range.startContainer) ||
    range.startContainer === regionEl
  ) {
    return range
  }

  const container = range.startContainer
  if (
    container.nodeType !== 1 ||
    !(container as Element).contains(regionEl)
  ) {
    return range
  }

  let branch: Node = regionEl
  while (branch.parentNode && branch.parentNode !== container) {
    branch = branch.parentNode
  }
  if (branch.parentNode !== container) return range

  const branchIndex = Array.prototype.indexOf.call(container.childNodes, branch)
  if (branchIndex < 0) return range

  const normalized = regionEl.ownerDocument.createRange()
  normalized.selectNodeContents(regionEl)
  // Offset at/before the branch means the caret is on the region's leading
  // edge; an offset after it means the trailing edge.
  normalized.collapse(range.startOffset <= branchIndex)
  return normalized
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

// The caret's horizontal (client) x position, or null if it can't be
// measured. Collapsed selections sometimes return a 0,0,0,0 rect; fall
// back to a temporary zero-width marker, same trick as isCaretOnEdge.
function caretClientX(range: Range): number | null {
  let rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) {
    const marker = document.createElement('span')
    marker.textContent = '​' // zero-width space
    const probe = range.cloneRange()
    probe.collapse(true)
    try {
      probe.insertNode(marker)
      rect = marker.getBoundingClientRect()
    } catch {
      return null
    } finally {
      marker.parentNode?.removeChild(marker)
    }
  }
  return rect.left
}

// caretRangeFromPoint that works inside a shadow root, across browsers.
// Chrome: shadowRoot.caretPositionFromPoint / document.caretRangeFromPoint
// (both pierce shadow trees). Firefox: document.caretPositionFromPoint.
function caretFromPoint(
  shadowRoot: ShadowRoot,
  x: number,
  y: number,
): { node: Node; offset: number } | null {
  const sr = shadowRoot as unknown as {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (typeof sr.caretPositionFromPoint === 'function') {
    const pos = sr.caretPositionFromPoint(x, y)
    if (pos) return { node: pos.offsetNode, offset: pos.offset }
  }
  const doc = document as unknown as {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  if (typeof doc.caretRangeFromPoint === 'function') {
    const r = doc.caretRangeFromPoint(x, y)
    if (r) return { node: r.startContainer, offset: r.startOffset }
  }
  if (typeof doc.caretPositionFromPoint === 'function') {
    const pos = doc.caretPositionFromPoint(x, y)
    if (pos) return { node: pos.offsetNode, offset: pos.offset }
  }
  return null
}

// Focus `target` and place the caret at horizontal position `x` on the
// block's entry line (top line when arriving from above / going down,
// bottom line when arriving from below / going up). Returns false if the
// point-based hit test couldn't land a caret inside `target`, so the
// caller can fall back to start/end placement.
function focusRegionAtX(
  shadowRoot: ShadowRoot,
  target: HTMLElement,
  direction: 'up' | 'down',
  x: number,
): boolean {
  const rect = target.getBoundingClientRect()
  if (rect.height === 0) return false
  // Clamp x into the block's content box so we don't probe past its edge.
  const clampedX = Math.min(Math.max(x, rect.left + 1), rect.right - 1)
  // Probe a few px inside the entry line. Going down → first line (top);
  // going up → last line (bottom).
  const y = direction === 'down' ? rect.top + 4 : rect.bottom - 4
  const hit = caretFromPoint(shadowRoot, clampedX, y)
  if (!hit) return false
  // The hit must resolve to a node inside `target` (caretFromPoint can
  // land on an adjacent block if the probe y is slightly off).
  let n: Node | null = hit.node
  let inside = false
  while (n) {
    if (n === target) { inside = true; break }
    n = n.parentNode
  }
  if (!inside) return false

  const range = document.createRange()
  try {
    range.setStart(hit.node, hit.offset)
    range.collapse(true)
  } catch {
    return false
  }
  const sel =
    (shadowRoot as unknown as { getSelection?: () => Selection | null }).getSelection?.() ||
    window.getSelection()
  if (!sel) return false
  sel.removeAllRanges()
  sel.addRange(range)
  target.focus({ preventScroll: true })
  return true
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

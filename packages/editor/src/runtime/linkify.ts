/**
 * URL auto-linking for editable document regions.
 *
 * When a user types, pastes, or imports a bare URL it lands as plain
 * text. `linkifyElement` walks an element's text nodes and wraps any
 * http(s) URL in a real anchor so it becomes a clickable link.
 */

// Bare http(s) URL — runs until whitespace or '<'. Trailing sentence
// punctuation is trimmed off the match by the caller.
const URL_RE = /https?:\/\/[^\s<]+/gi

const TRAILING_PUNCT = /[.,;:!?)\]}'"]+$/

// Text inside these elements is left alone — it's either already a
// link or meant to be shown literally.
const SKIP_TAGS = new Set(['A', 'CODE', 'PRE', 'SCRIPT', 'STYLE', 'KBD', 'SAMP'])

/** True when the trimmed string is exactly one http(s) URL. */
export function isUrl(value: string): boolean {
  return /^https?:\/\/\S+$/i.test(value.trim())
}

/**
 * Wrap bare http(s) URLs in an element's text nodes with anchor tags,
 * in place. Returns true when something was linked.
 *
 * DOM-based (not an innerHTML regex) so existing markup and entities
 * are never disturbed. The caret position is NOT preserved — call this
 * when the element is losing focus (on blur), not mid-edit.
 */
export function linkifyElement(root: HTMLElement): boolean {
  const doc = root.ownerDocument
  if (!doc) return false

  // Collect target text nodes first — mutating during the walk would
  // invalidate the TreeWalker.
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const targets: Text[] = []
  let node: Node | null
  while ((node = walker.nextNode())) {
    const text = node as Text
    if (!text.nodeValue || !/https?:\/\//i.test(text.nodeValue)) continue
    let inSkip = false
    let parent: Element | null = text.parentElement
    while (parent && parent !== root) {
      if (SKIP_TAGS.has(parent.tagName)) {
        inSkip = true
        break
      }
      parent = parent.parentElement
    }
    if (!inSkip) targets.push(text)
  }
  if (targets.length === 0) return false

  let changed = false
  for (const text of targets) {
    const value = text.nodeValue ?? ''
    URL_RE.lastIndex = 0
    if (!URL_RE.test(value)) continue

    URL_RE.lastIndex = 0
    const frag = doc.createDocumentFragment()
    let last = 0
    let match: RegExpExecArray | null
    while ((match = URL_RE.exec(value)) !== null) {
      let url = match[0]
      // Don't pull a trailing period / paren / comma into the href.
      const trailing = url.match(TRAILING_PUNCT)
      const tail = trailing ? trailing[0] : ''
      if (tail) url = url.slice(0, -tail.length)
      if (!url) continue

      if (match.index > last) {
        frag.appendChild(doc.createTextNode(value.slice(last, match.index)))
      }
      const anchor = doc.createElement('a')
      anchor.setAttribute('href', url)
      anchor.setAttribute('target', '_blank')
      anchor.setAttribute('rel', 'noopener noreferrer')
      anchor.textContent = url
      frag.appendChild(anchor)
      if (tail) frag.appendChild(doc.createTextNode(tail))
      last = match.index + match[0].length
    }
    if (last < value.length) {
      frag.appendChild(doc.createTextNode(value.slice(last)))
    }
    text.parentNode?.replaceChild(frag, text)
    changed = true
  }
  return changed
}

/**
 * HTML-escape a string for safe interpolation into an attribute or
 * element body.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * A standalone anchor tag for a URL — used when the editor inserts a
 * link at a collapsed caret (no text selected to wrap).
 */
export function anchorHtml(url: string): string {
  const safe = escapeHtml(url)
  return `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>`
}

import type { BlockType } from '../blocks/block-types'

/**
 * Canonical serialization for a document shell.
 *
 * The shell string is produced by two different serializers that never agree
 * byte-for-byte:
 *
 *   • the client's optimistic structural edits use the browser's DOMParser and
 *     serialize with `documentElement.outerHTML`, which *structurally cannot*
 *     emit a doctype — `documentElement` is <html>, and the doctype is its
 *     sibling on the document, not a descendant;
 *   • the server's mutation engine uses cheerio, whose `$.html()` always
 *     re-emits `<!DOCTYPE html>`.
 *
 * So a successful structural commit returns a shell that differs from the
 * optimistic one on every mutation of every doctype-bearing document, purely
 * cosmetically. Assigning it straight into state changes the `html` prop, which
 * tears down and rebuilds the entire shadow tree — destroying every
 * contenteditable element, the native undo stack, and all wired listeners — for
 * a document that was already correct.
 *
 * Running both sides through the same DOMParser round-trip puts them in one
 * serialization so they can be compared for real difference instead of
 * incidental difference.
 *
 * Returns the input unchanged when no DOM is available (server render) or when
 * parsing fails, so callers can use it unconditionally.
 */
export function normalizeShellHtml(html: string): string {
  // Parsing '' yields a valid empty document that serializes to a full
  // <html><head></head><body></body></html> skeleton. Never synthesize
  // structure out of nothing — a blank shell has to stay blank.
  if (!html || !html.trim()) return html
  if (typeof DOMParser === 'undefined') return html
  try {
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const root = parsed.documentElement
    if (!root) return html
    const serialized = root.outerHTML
    // A parse that yields an empty <html> shell means the input wasn't HTML we
    // can round-trip safely. Prefer the original over silently emptying a doc.
    if (!serialized || !serialized.trim()) return html
    return serialized
  } catch {
    return html
  }
}

/**
 * True when two shells describe the same document and differ only in how they
 * were serialized. Use this to decide whether a shell update is worth a
 * re-render.
 */
export function shellHtmlEquivalent(a: string, b: string): boolean {
  return a === b || normalizeShellHtml(a) === normalizeShellHtml(b)
}

/**
 * Rewrite a region wrapper synchronously for the structural conversions that
 * do not need a server-generated region key. The caller can paint this shell
 * immediately and persist the equivalent mutation in the background.
 */
export function optimisticConvertShell(
  currentHtml: string,
  regionKey: string,
  blockType: BlockType,
): { newHtml: string; newRowContent: string } | null {
  if (blockType.insertOnly || typeof DOMParser === 'undefined') return null
  try {
    const parsed = new DOMParser().parseFromString(currentHtml, 'text/html')
    const target = Array.from(
      parsed.querySelectorAll<HTMLElement>('[data-editable-region]'),
    ).find((element) => element.getAttribute('data-editable-region') === regionKey)
    if (!target) return null

    const targetTag = target.tagName.toLowerCase()
    const targetIsLi = targetTag === 'li'
    const parentList = target.parentElement
    const inList =
      !!parentList && (parentList.tagName === 'UL' || parentList.tagName === 'OL')

    const buildNew = (): HTMLElement => {
      const element = parsed.createElement(blockType.tag)
      if (blockType.className) element.setAttribute('class', blockType.className)
      element.setAttribute('data-editable-region', regionKey)
      element.innerHTML = `{{${regionKey}}}`
      return element
    }

    const newRowContent = blockType.initialContent ?? ''

    if (targetIsLi && blockType.wrap) {
      if (
        inList &&
        parentList!.tagName.toLowerCase() === blockType.wrap
      ) {
        target.replaceWith(buildNew())
      } else if (inList && parentList!.children.length === 1) {
        const wrapper = parsed.createElement(blockType.wrap)
        wrapper.appendChild(buildNew())
        parentList!.replaceWith(wrapper)
      } else {
        return null
      }
      return { newHtml: parsed.documentElement.outerHTML, newRowContent }
    }

    if (targetIsLi && !blockType.wrap) {
      if (inList && parentList!.children.length === 1) {
        parentList!.replaceWith(buildNew())
        return { newHtml: parsed.documentElement.outerHTML, newRowContent }
      }
      return null
    }

    if (!targetIsLi && blockType.wrap) {
      const wrapper = parsed.createElement(blockType.wrap)
      wrapper.appendChild(buildNew())
      target.replaceWith(wrapper)
      return { newHtml: parsed.documentElement.outerHTML, newRowContent }
    }

    target.replaceWith(buildNew())
    return { newHtml: parsed.documentElement.outerHTML, newRowContent }
  } catch {
    return null
  }
}

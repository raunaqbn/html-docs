import { randomUUID } from 'crypto'
import * as cheerio from 'cheerio'

// Cheerio uses domhandler under the hood. We define a minimal Element type
// that captures the fields we read from cheerio elements.
type CheerioElement = {
  tagName?: string
  parent?: CheerioElement | null
}

export interface ParsedDocument {
  shellHtml: string
  regions: Record<string, string>
}

// Inline / leaf-level text-bearing elements that should be editable
// when they contain only text (no nested editable elements)
const INLINE_EDITABLE_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'span',
  'li', 'td', 'th',
  'blockquote', 'figcaption',
  'a', 'label', 'button',
  'strong', 'em', 'b', 'i', 'u', 's',
  'mark', 'small', 'time', 'sub', 'sup',
  'dt', 'dd', 'caption', 'summary',
  'div', // Important: stat-card numbers, etc. are often in divs
])

// Block-level container elements that should be treated as a single
// editable region even with nested content (preserves syntax highlighting)
const BLOCK_EDITABLE_TAGS = new Set([
  'pre', 'code',
])

// Tags whose content should never be turned into an editable region
const SKIP_TAGS = new Set([
  'script', 'style', 'noscript', 'iframe', 'svg', 'canvas',
  'video', 'audio', 'object', 'embed', 'head', 'meta', 'link',
])

// Dangerous attributes to remove
const DANGEROUS_ATTRS = [
  'onerror', 'onload', 'onclick', 'onmouseover', 'onmouseout',
  'onmousedown', 'onmouseup', 'onkeydown', 'onkeyup', 'onkeypress',
  'onfocus', 'onblur', 'onchange', 'onsubmit', 'onreset',
]

/**
 * Basic HTML sanitization - removes scripts, iframes, dangerous attributes
 */
function sanitizeHtml(html: string): string {
  let cleaned = html

  cleaned = cleaned.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
  cleaned = cleaned.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
  cleaned = cleaned.replace(/<iframe\b[^>]*\/>/gi, '')
  cleaned = cleaned.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')

  for (const attr of DANGEROUS_ATTRS) {
    const attrRegex = new RegExp(`\\s${attr}\\s*=\\s*["'][^"']*["']`, 'gi')
    cleaned = cleaned.replace(attrRegex, '')
  }

  cleaned = cleaned.replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"')
  cleaned = cleaned.replace(/src\s*=\s*["']javascript:[^"']*["']/gi, '')

  return cleaned
}

/**
 * Parses HTML into a DOM tree and marks editable regions.
 *
 * Strategy:
 *  1. First pass — mark <pre> and <code> as block-editable regions
 *     (their inner HTML is preserved so syntax highlighting stays intact).
 *  2. Second pass — mark any element from INLINE_EDITABLE_TAGS that:
 *     - has not already been marked
 *     - is not inside an already-marked region
 *     - contains text content
 *     - has no child elements that are themselves editable candidates
 *
 * The second pass walks bottom-up so the innermost text-bearing elements
 * win. Wrapper <div>s containing other editable children are skipped.
 */
export function parseHtml(rawHtml: string): ParsedDocument {
  const cleanHtml = sanitizeHtml(rawHtml)
  const regions: Record<string, string> = {}

  const $ = cheerio.load(cleanHtml, { xml: false })

  // ---- Pass 1: block-level editable regions (pre, code) ----
  const blockSelector = Array.from(BLOCK_EDITABLE_TAGS).join(',')
  $(blockSelector).each((_, el) => {
    const $el = $(el)
    const tagName = (el as unknown as CheerioElement).tagName?.toLowerCase()

    // Skip <code> that lives inside a <pre> — the <pre> wrapper handles it
    if (tagName === 'code' && $el.parents('pre').length > 0) {
      return
    }

    // Skip if already marked
    if ($el.attr('data-editable-region')) return

    // Skip empty
    const innerHtml = $el.html() ?? ''
    if (!innerHtml.trim()) return

    const regionKey = `region-${randomUUID().slice(0, 8)}`
    regions[regionKey] = innerHtml
    $el.attr('data-editable-region', regionKey)
    $el.html(`{{${regionKey}}}`)
  })

  // ---- Pass 2: inline / leaf text-bearing editable regions ----
  // Walk bottom-up so innermost elements get marked first; their parents
  // will then see they have nested editable children and be skipped.
  const candidateSelector = Array.from(INLINE_EDITABLE_TAGS).join(',')
  const candidates: CheerioElement[] = []
  $(candidateSelector).each((_, el) => {
    candidates.push(el as unknown as CheerioElement)
  })

  // Sort deepest-first by walking up the parent chain
  const depthOf = (el: CheerioElement): number => {
    let d = 0
    let cur: any = el.parent
    while (cur) {
      d++
      cur = cur.parent
    }
    return d
  }
  candidates.sort((a, b) => depthOf(b) - depthOf(a))

  for (const el of candidates) {
    const $el = $(el as any)
    const tagName = (el as unknown as CheerioElement).tagName?.toLowerCase()
    if (!tagName) continue

    // Skip if already marked
    if ($el.attr('data-editable-region')) continue

    // Skip if any ancestor is already an editable region (avoid double-wrapping)
    if ($el.parents('[data-editable-region]').length > 0) continue

    // Skip if any ancestor is a skip tag
    if ($el.parents(Array.from(SKIP_TAGS).join(',')).length > 0) continue

    // Skip if content is empty/whitespace
    const innerHtml = $el.html() ?? ''
    if (!innerHtml.trim()) continue

    // Skip if this element has descendant editable regions already marked
    if ($el.find('[data-editable-region]').length > 0) continue

    // For container-ish tags (div, blockquote, td, th, li), skip if they
    // contain other element children that are themselves block-level
    // editable candidates — let the children be the regions instead.
    if (tagName === 'div' || tagName === 'blockquote' || tagName === 'li' || tagName === 'td' || tagName === 'th') {
      const hasEditableChildElement = $el.children().toArray().some((child) => {
        const childTag = (child as unknown as CheerioElement).tagName?.toLowerCase()
        return childTag && (INLINE_EDITABLE_TAGS.has(childTag) || BLOCK_EDITABLE_TAGS.has(childTag))
      })
      if (hasEditableChildElement) continue
    }

    const regionKey = `region-${randomUUID().slice(0, 8)}`
    regions[regionKey] = innerHtml.trim()
    $el.attr('data-editable-region', regionKey)
    $el.html(`{{${regionKey}}}`)
  }

  // cheerio wraps fragments in <html><head/><body/></html>. Extract body
  // content if a full doc wasn't passed in; otherwise return the full doc.
  const looksLikeFullDoc = /<html[\s>]/i.test(cleanHtml) || /<!doctype/i.test(cleanHtml)
  const shellHtml = looksLikeFullDoc ? $.html() : ($('body').html() ?? $.html())

  return {
    shellHtml,
    regions,
  }
}

/**
 * Reconstructs full HTML from shell and regions
 */
export function reconstructHtml(
  shellHtml: string,
  regions: Record<string, string>,
): string {
  let html = shellHtml

  for (const [key, content] of Object.entries(regions)) {
    html = html.replace(`{{${key}}}`, content)
  }

  return html
}

/**
 * Extracts title from HTML document
 */
export function extractTitle(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i)
  if (titleMatch?.[1]) {
    return titleMatch[1].trim()
  }

  const h1Match = html.match(/<h1[^>]*>([^<]*)<\/h1>/i)
  if (h1Match?.[1]) {
    return h1Match[1].trim()
  }

  return 'Untitled Document'
}

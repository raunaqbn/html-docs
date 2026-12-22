import * as cheerio from 'cheerio'

// Works in browsers, Node 19+, and Electron (main + renderer) without
// pulling in the Node 'crypto' module, which a renderer bundle can't load.
const randomUUID = () => globalThis.crypto.randomUUID()
const REGION_KEY_PATTERN = /^region-[a-z0-9][a-z0-9_-]{0,99}$/i

function stableHash(value: string): string {
  // 64-bit FNV-1a keeps stable agent IDs compact without the meaningful
  // collision risk of a 32-bit hash on multi-thousand-block documents.
  let hash = 0xcbf29ce484222325n
  for (let index = 0; index < value.length; index += 1) {
    hash ^= BigInt(value.charCodeAt(index))
    hash = BigInt.asUintN(64, hash * 0x100000001b3n)
  }
  return hash.toString(36)
}

function keyFromStableBlockId(value: string | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  if (REGION_KEY_PATTERN.test(trimmed)) return trimmed
  return `region-${stableHash(trimmed)}`
}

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

/**
 * Tags that should become editable regions when their direct content is
 * "leaf-like" — i.e. they contain text and possibly inline formatting,
 * but no other elements that are themselves block-level editable.
 *
 * Inline formatting tags like <strong>, <em>, <a>, <span> are intentionally
 * NOT in this list. They live INSIDE another editable region (e.g. a <p>
 * or <li>) and the parent owns the whole text-with-formatting blob.
 *
 * <div> is included because real-world content (stat cards, ad-hoc
 * containers) often uses divs as text holders. We only mark a <div> as a
 * region when it's a leaf — see the container check below.
 */
const EDITABLE_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p',
  'li', 'td', 'th',
  'blockquote', 'figcaption',
  'dt', 'dd', 'caption', 'summary',
  'div',
])

/**
 * Block-level container elements that should be treated as a single
 * editable region even with nested content (preserves syntax highlighting
 * and the structural integrity of code).
 */
const BLOCK_EDITABLE_TAGS = new Set([
  'pre',
])

/**
 * Tags whose content should never be turned into an editable region.
 */
const SKIP_PARENTS = new Set([
  'script', 'style', 'noscript', 'iframe', 'svg', 'canvas',
  'video', 'audio', 'object', 'embed', 'head',
])

// Dangerous attributes to remove
const DANGEROUS_ATTRS = [
  'onerror', 'onload', 'onclick', 'onmouseover', 'onmouseout',
  'onmousedown', 'onmouseup', 'onkeydown', 'onkeyup', 'onkeypress',
  'onfocus', 'onblur', 'onchange', 'onsubmit', 'onreset',
]

/**
 * `<script src="…">` URLs that survive sanitization. AI tools (Claude, GPT,
 * Gemini) all default to importing styling/behavior from these CDNs, and
 * stripping them produces a visually broken document on import. Inline
 * `<script>` tags (no `src`) are always removed regardless of this list.
 *
 * Matched against the full src URL via case-insensitive substring. To add
 * support for a new framework, append its canonical CDN URL fragment.
 *
 * SECURITY NOTE: shadow DOM isolates *styles* not *JavaScript* — anything we
 * let through has access to `document`, `window`, cookies, and localStorage.
 * Only add CDNs you'd embed in your own page.
 */
const SCRIPT_SRC_ALLOWLIST = [
  // Tailwind CSS (the single biggest cause of "imported HTML looks wrong")
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net/npm/tailwindcss',
  // Alpine.js
  'cdn.jsdelivr.net/npm/alpinejs',
  'unpkg.com/alpinejs',
  // htmx
  'unpkg.com/htmx.org',
  'cdn.jsdelivr.net/npm/htmx.org',
  // Charts
  'cdn.jsdelivr.net/npm/chart.js',
  // Icons
  'unpkg.com/lucide',
  'cdn.jsdelivr.net/npm/lucide',
  'kit.fontawesome.com',
  // Syntax highlighting
  'cdnjs.cloudflare.com/ajax/libs/highlight.js',
  'cdnjs.cloudflare.com/ajax/libs/prism',
  // Diagrams (fallback — server-side pre-render converts to inline SVG
  // at import time, but if that fails the CDN script handles rendering)
  'cdn.jsdelivr.net/npm/mermaid',
  // Maps (Leaflet — the default agent choice when a doc needs a real map)
  'unpkg.com/leaflet',
  'cdn.jsdelivr.net/npm/leaflet',
  'cdnjs.cloudflare.com/ajax/libs/leaflet',
]

function isAllowedScriptSrc(src: string): boolean {
  const lower = src.toLowerCase()
  return SCRIPT_SRC_ALLOWLIST.some((allowed) => lower.includes(allowed.toLowerCase()))
}

/**
 * Basic HTML sanitization - removes scripts (except allowlisted CDN srcs),
 * iframes, dangerous attributes.
 *
 * @param allowInlineScripts - When true, inline <script> blocks (no src) are
 *   preserved AND inline `on*` event handlers (onclick, onchange, etc.) are
 *   kept. Use only for HTML the user explicitly pasted or uploaded — never
 *   for URL-fetched HTML from arbitrary third-party sites.
 *
 *   The on-handler preservation matters because the most common pattern in
 *   imported decks/slides/landing pages is `<button onclick="next()">`.
 *   Stripping these when we're already trusting the inline `<script>` that
 *   defines `next()` is inconsistent and breaks the doc with no security
 *   benefit (the script is already running).
 */
function sanitizeHtml(html: string, allowInlineScripts = false): string {
  let cleaned = html

  // Replace each <script>…</script> with empty string UNLESS it has an
  // allowlisted `src` OR the caller explicitly opted-in to inline scripts.
  cleaned = cleaned.replace(
    /<script\b([^>]*)>[\s\S]*?<\/script>|<script\b([^>]*)\/>/gi,
    (match, attrs1, attrs2) => {
      const attrs = attrs1 ?? attrs2 ?? ''
      const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i)
      if (srcMatch && isAllowedScriptSrc(srcMatch[1])) {
        return match
      }
      // Keep inline script if the caller trusts the source
      if (!srcMatch && allowInlineScripts) {
        return match
      }
      return ''
    },
  )

  // Strip <iframe> and <noscript> ONLY when we're NOT preserving inline
  // scripts. When allowInlineScripts is true, the document's JS may
  // dynamically create iframes (e.g. YouTube/Spotify embeds written as
  // innerHTML template literals). The text-level regex can't distinguish
  // between a real <iframe> element and a string literal containing
  // "<iframe>" inside a <script>, so stripping in trusted mode silently
  // breaks those embeds.
  if (!allowInlineScripts) {
    cleaned = cleaned.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    cleaned = cleaned.replace(/<iframe\b[^>]*\/>/gi, '')
    cleaned = cleaned.replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
  }

  // Strip inline event handlers (onclick, onload, etc.) ONLY when we're not
  // preserving inline scripts. If we kept the script that defines `next()`
  // but stripped `onclick="next()"`, the button silently dies — which is
  // exactly the "next button doesn't work" bug users keep hitting.
  if (!allowInlineScripts) {
    for (const attr of DANGEROUS_ATTRS) {
      const attrRegex = new RegExp(`\\s${attr}\\s*=\\s*["'][^"']*["']`, 'gi')
      cleaned = cleaned.replace(attrRegex, '')
    }
  }

  cleaned = cleaned.replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"')
  cleaned = cleaned.replace(/src\s*=\s*["']javascript:[^"']*["']/gi, '')

  return cleaned
}

export class RegionPayloadError extends Error {}

/**
 * Parses HTML into a DOM tree and marks editable regions.
 *
 * Strategy:
 *  1. Block pass — mark <pre> blocks as a single region (keeps code
 *     formatting / syntax highlighting intact).
 *  2. Element pass — for every element in EDITABLE_TAGS that:
 *       - is not inside a SKIP_PARENTS ancestor (script/style/etc.)
 *       - does not contain any descendant that is itself an EDITABLE_TAG
 *         or BLOCK_EDITABLE_TAG element
 *       - has non-empty text content
 *     mark the element as a region whose value is its full innerHTML
 *     (including inline tags like <strong>, <em>, <a>, <span>).
 *
 *  This means a paragraph like
 *      <p>foo <strong>bar</strong> baz</p>
 *  becomes ONE region containing "foo <strong>bar</strong> baz",
 *  not three regions.
 */
export function parseHtml(
  rawHtml: string,
  options?: {
    allowInlineScripts?: boolean
    /**
     * Re-collect elements that ALREADY carry a data-editable-region
     * attribute: their innerHTML goes back into the regions map under the
     * existing key and is replaced with the {{placeholder}}. Required when
     * parsing a document that was previously saved with regions inlined
     * (the desktop vault round-trip, or a PUT'd reconstructed doc) —
     * without it those elements are skipped entirely, their content stays
     * baked into the shell, and the regions map omits them. Off by default
     * to preserve the historical import behavior.
     */
    recollectExistingRegions?: boolean
    /** A shell alone has no content to import. Reject it before any writes. */
    rejectRegionPlaceholders?: boolean
  },
): ParsedDocument {
  const cleanHtml = sanitizeHtml(rawHtml, options?.allowInlineScripts ?? false)
  const regions: Record<string, string> = {}
  const usedRegionKeys = new Set<string>()

  const $ = cheerio.load(cleanHtml, { xml: false })

  const allocateRegionKey = ($el: cheerio.Cheerio<any>): string => {
    const preferred =
      keyFromStableBlockId($el.attr('data-editable-region')) ||
      keyFromStableBlockId($el.attr('data-hd-block-id')) ||
      `region-${randomUUID().slice(0, 8)}`
    let key = preferred
    let suffix = 2
    while (usedRegionKeys.has(key)) {
      key = `${preferred.slice(0, 94)}-${suffix}`
      suffix += 1
    }
    usedRegionKeys.add(key)
    return key
  }

  const skipParentsSelector = Array.from(SKIP_PARENTS).join(',')

  const isInsideSkipParent = ($el: cheerio.Cheerio<any>): boolean => {
    return $el.parents(skipParentsSelector).length > 0
  }

  // ---- Pass 0 (opt-in): re-collect previously attributed regions ----
  // Runs before the detection passes so the placeholder swap is in place
  // when the descendant/ancestor guards below look at the tree.
  if (options?.recollectExistingRegions) {
    $('[data-editable-region]').each((_, el) => {
      const $el = $(el)
      const key = allocateRegionKey($el)
      $el.attr('data-editable-region', key)
      const innerHtml = $el.html() ?? ''
      if (options.rejectRegionPlaceholders && /\{\{region-[a-z0-9_-]+\}\}/i.test(innerHtml)) {
        throw new RegionPayloadError('Unresolved region placeholder. Send reconstructed HTML with region content or PATCH individual regions.')
      }
      // Already in shell form ({{key}} placeholder) — nothing to collect.
      if (innerHtml.trim() === `{{${key}}}`) {
        regions[key] = regions[key] ?? ''
        return
      }
      // Empty regions (hr/iframe insertOnly blocks, blank paragraphs):
      // record the row but don't inject a placeholder into void elements.
      if (!innerHtml.trim()) {
        regions[key] = ''
        const tag = ($el.prop('tagName') ?? '').toLowerCase()
        if (tag !== 'hr' && tag !== 'iframe' && tag !== 'img' && tag !== 'br') {
          $el.html(`{{${key}}}`)
        }
        return
      }
      regions[key] = innerHtml
      $el.html(`{{${key}}}`)
    })
  }

  // ---- Pass 1: <pre> blocks become atomic editable regions ----
  $('pre').each((_, el) => {
    const $el = $(el)
    if ($el.attr('data-editable-region')) return
    if (isInsideSkipParent($el)) return
    // Skip mermaid diagram blocks — rendered by the mermaid library at runtime
    if (/\bmermaid\b/.test(($el.attr('class') || '').toLowerCase())) return

    const innerHtml = $el.html() ?? ''
    if (!innerHtml.trim()) return

    const regionKey = allocateRegionKey($el)
    regions[regionKey] = innerHtml
    $el.attr('data-editable-region', regionKey)
    $el.html(`{{${regionKey}}}`)
  })

  // ---- Pass 2: editable element pass ----
  // We process candidates depth-first so deeper elements are visited
  // first; outer wrappers that contain editable children are then
  // skipped because they would otherwise nest regions.
  const candidateSelector = Array.from(EDITABLE_TAGS).join(',')
  const candidates: any[] = []
  $(candidateSelector).each((_, el) => {
    candidates.push(el)
  })

  // Sort by tree depth descending — deepest first.
  const depthOf = (el: any): number => {
    let d = 0
    let cur = el?.parent
    while (cur) {
      d++
      cur = cur.parent
    }
    return d
  }
  candidates.sort((a, b) => depthOf(b) - depthOf(a))

  // Combined selector for "anything that already is or might be a region"
  const editableDescendantSelector = [
    '[data-editable-region]',
    ...EDITABLE_TAGS,
    ...BLOCK_EDITABLE_TAGS,
  ].join(',')

  for (const el of candidates) {
    const $el = $(el)
    const tagName = (el as CheerioElement).tagName?.toLowerCase()
    if (!tagName) continue

    // Skip if already a region
    if ($el.attr('data-editable-region')) continue

    // Skip if any ancestor is a skip-parent (script/style/head/etc.)
    if (isInsideSkipParent($el)) continue

    // Skip mermaid diagram blocks — they contain diagram definitions that
    // the mermaid library renders into SVG at runtime. Making them editable
    // regions interferes with the SVG replacement and shows blank boxes.
    const elClasses = ($el.attr('class') || '').toLowerCase()
    if (/\bmermaid\b/.test(elClasses)) continue

    // Skip if any ancestor is already an editable region
    if ($el.parents('[data-editable-region]').length > 0) continue

    // Skip if descendant contains another editable candidate or an
    // already-marked region (avoid nesting / double-wrapping)
    if ($el.find(editableDescendantSelector).length > 0) continue

    // Empty-element handling. Text-bearing tags (p, h1-h6, li, td, th,
    // blockquote, etc.) get a region key even when empty so that JS-driven
    // SPAs can populate them at runtime and the user can still edit /
    // comment on the populated content. <div> stays subject to the layout
    // filter below — empty divs are usually structural, not content.
    const innerHtml = $el.html() ?? ''
    if (!innerHtml.trim() && tagName === 'div') continue
    if (tagName === 'div') {
      const text = $el.text().trim()
      if (!text) continue
    }

    const regionKey = allocateRegionKey($el)
    regions[regionKey] = innerHtml.trim()
    $el.attr('data-editable-region', regionKey)
    $el.html(`{{${regionKey}}}`)
  }

  // cheerio wraps fragments in <html><head/><body/></html>. Return the
  // full doc when one was passed in; otherwise return the body content.
  //
  // Fragments need care: a document authored without <!doctype>/<html> but
  // starting with <meta>/<title>/<style> has all of those hoisted into the
  // synthesized <head> by the parser. Returning only $('body').html() would
  // silently drop the document's entire stylesheet — every class name
  // survives and no CSS does, so the doc renders completely unstyled with
  // no error. Carry the head's style/link assets over into the shell.
  const looksLikeFullDoc = /<html[\s>]/i.test(cleanHtml) || /<!doctype/i.test(cleanHtml)
  let shellHtml: string
  if (looksLikeFullDoc) {
    shellHtml = $.html()
  } else {
    const bodyHtml = $('body').html()
    if (bodyHtml === null) {
      shellHtml = $.html()
    } else {
      const headAssets = $('head')
        .children('style, link[rel="stylesheet"], script')
        .toArray()
        .map((node) => $.html(node))
        .join('\n')
      shellHtml = headAssets ? `${headAssets}\n${bodyHtml}` : bodyHtml
    }
  }

  return {
    shellHtml,
    regions,
  }
}

/**
 * Reconstructs full HTML from shell and regions.
 *
 * Uses a single pass with a regex so identical placeholders (shouldn't
 * happen but defensive) all get replaced and so we don't pay O(n*m) for
 * documents with hundreds of regions.
 */
export function reconstructHtml(
  shellHtml: string,
  regions: Record<string, string>,
): string {
  return shellHtml.replace(/\{\{(region-[a-z0-9][a-z0-9_-]*)\}\}/gi, (match, key) => {
    return key in regions ? regions[key] : match
  })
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

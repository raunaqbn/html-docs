/**
 * Image preservation for LLM-based document transformations (beautify,
 * convert, import).
 *
 * Problem: when the full HTML — including long Supabase storage URLs or
 * data URIs — is sent to the LLM for redesign, images are frequently
 * dropped or mangled. The URLs are noisy, token-expensive, and easy for
 * the model to skip.
 *
 * Solution: before the LLM call, extract every <img> src and replace it
 * with a short numbered placeholder. After the LLM returns, swap the
 * placeholders back. A final safety-net pass re-inserts any images the
 * model still dropped.
 */

import * as cheerio from 'cheerio'

// ── Types ───────────────────────────────────────────────────────────

export type ImageEntry = {
  placeholder: string
  src: string
  alt?: string
  width?: string
  height?: string
}

export type ImageExtractionResult = {
  /** Source HTML with image src values replaced by short placeholders */
  processedHtml: string
  /** Placeholder → original image info */
  imageMap: Map<string, ImageEntry>
  /** System-prompt fragment listing every image the LLM must keep */
  preservationPrompt: string
}

// ── Constants ───────────────────────────────────────────────────────

const PLACEHOLDER_PREFIX = '__HDIMG_'
const PLACEHOLDER_SUFFIX = '__'

// ── Public API ──────────────────────────────────────────────────────

/**
 * Scan the source HTML for <img> elements, replace each src with a short
 * placeholder, and return the mapping plus a prompt fragment that tells
 * the LLM to preserve every image.
 *
 * Handles Supabase storage URLs, external URLs, and data URIs alike.
 */
export function extractAndReplaceImages(html: string): ImageExtractionResult {
  const $ = cheerio.load(html, { xml: false })
  const imageMap = new Map<string, ImageEntry>()
  let index = 1

  $('img').each((_, el) => {
    const $el = $(el)
    const src = $el.attr('src')
    if (!src) return
    // Skip if already a placeholder (defensive)
    if (src.startsWith(PLACEHOLDER_PREFIX)) return

    const placeholder = `${PLACEHOLDER_PREFIX}${index}${PLACEHOLDER_SUFFIX}`
    imageMap.set(placeholder, {
      placeholder,
      src,
      alt: $el.attr('alt') || undefined,
      width: $el.attr('width') || undefined,
      height: $el.attr('height') || undefined,
    })

    $el.attr('src', placeholder)
    index++
  })

  // Re-serialize. Cheerio wraps fragments in <html><head><body>; detect
  // whether the original was a full document or a fragment.
  const looksLikeFullDoc =
    /<html[\s>]/i.test(html) || /<!doctype/i.test(html)
  const processedHtml = looksLikeFullDoc
    ? $.html()
    : ($('body').html() ?? $.html())

  // Build the prompt fragment
  let preservationPrompt = ''
  if (imageMap.size > 0) {
    const lines = Array.from(imageMap.values()).map((e) => {
      const desc = e.alt ? ` (alt: "${e.alt}")` : ''
      return `  - ${e.placeholder}${desc}`
    })
    preservationPrompt = [
      '',
      'IMAGE PRESERVATION (MANDATORY):',
      `The source HTML contains ${imageMap.size} image(s). Their src attributes have been replaced with short placeholders for brevity.`,
      'You MUST include ALL of the following <img> tags in your output, using the EXACT placeholder as the src value:',
      ...lines,
      '',
      'Place each image where it fits best in the redesigned layout. Wrapping images in <figure> with a <figcaption> is encouraged.',
      'Keep any existing alt, width, and height attributes.',
      'Do NOT omit, remove, or skip ANY image. Every placeholder listed above MUST appear as an <img src="…"> in your output.',
    ].join('\n')
  }

  return { processedHtml, imageMap, preservationPrompt }
}

/**
 * Replace all image placeholders in the LLM output with original src
 * URLs from the extraction map.
 */
export function restoreImages(
  html: string,
  imageMap: Map<string, ImageEntry>,
): string {
  let result = html
  for (const [placeholder, entry] of imageMap) {
    // Replace all occurrences — shouldn't be duplicated, but defensive.
    result = result.replaceAll(placeholder, entry.src)
  }
  return result
}

/**
 * Safety net: verify every extracted image survived the LLM round-trip.
 * If any are missing, append them in a section before </body>.
 */
export function ensureAllImagesPresent(
  html: string,
  imageMap: Map<string, ImageEntry>,
): string {
  if (imageMap.size === 0) return html

  const missing: ImageEntry[] = []
  for (const [, entry] of imageMap) {
    // Check if the original src appears anywhere in the output
    if (!html.includes(entry.src)) {
      missing.push(entry)
    }
  }

  if (missing.length === 0) return html

  // Build <figure> blocks for each missing image
  const figures = missing
    .map((e) => {
      const attrs = [`src="${escapeAttr(e.src)}"`]
      if (e.alt) attrs.push(`alt="${escapeAttr(e.alt)}"`)
      if (e.width) attrs.push(`width="${escapeAttr(e.width)}"`)
      if (e.height) attrs.push(`height="${escapeAttr(e.height)}"`)
      return [
        '      <figure style="margin:1.5rem 0;text-align:center">',
        `        <img ${attrs.join(' ')} style="max-width:100%;height:auto">`,
        e.alt
          ? `        <figcaption style="margin-top:0.5rem;font-size:0.875rem;color:#666">${escapeHtml(e.alt)}</figcaption>`
          : '',
        '      </figure>',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .join('\n')

  const section = [
    '',
    '    <section style="margin-top:2.5rem;padding-top:1.5rem;border-top:1px solid rgba(31,27,22,0.12)">',
    figures,
    '    </section>',
    '',
  ].join('\n')

  // Insert before </body> if present; otherwise append
  if (html.includes('</body>')) {
    return html.replace('</body>', `${section}</body>`)
  }
  return html + section
}

// ── Helpers ─────────────────────────────────────────────────────────

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

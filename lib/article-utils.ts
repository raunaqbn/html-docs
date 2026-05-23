/**
 * Pure utility helpers for the Articles feature.
 *
 * Kept outside `lib/actions/` so they don't inherit the
 * `'use server'` directive (which requires every export to
 * be an async function). Safe to import from Server Components
 * and client code alike.
 */

/**
 * Extract a plain-text description from HTML content.
 * Strips all tags, collapses whitespace, truncates to maxLen.
 */
export function extractDescription(html: string, maxLen = 160): string {
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{region-[a-z0-9]+\}\}/gi, '')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length <= maxLen) return text
  // Break at last word boundary before maxLen
  const truncated = text.slice(0, maxLen)
  const lastSpace = truncated.lastIndexOf(' ')
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated) + '…'
}

/**
 * Estimate reading time from HTML content (assumes ~200 wpm).
 */
export function estimateReadingTime(html: string): number {
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 200))
}

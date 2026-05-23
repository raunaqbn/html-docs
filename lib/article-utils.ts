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
 * Strips template tokens, tags, entities, collapses whitespace.
 * Skips the title if it appears at the start.
 */
export function extractDescription(html: string, maxLen = 160, title?: string): string {
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Skip title if it's repeated at the start of the body text
  let cleaned = text
  if (title) {
    const normalTitle = title.replace(/\s+/g, ' ').trim()
    if (cleaned.startsWith(normalTitle)) {
      cleaned = cleaned.slice(normalTitle.length).replace(/^[\s\-—:]+/, '').trim()
    }
  }

  // Skip very short residuals (like "60s" or just numbers)
  if (cleaned.length < 20) return ''

  if (cleaned.length <= maxLen) return cleaned
  const truncated = cleaned.slice(0, maxLen)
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

/**
 * Extract the first meaningful image URL from HTML content.
 * Skips tiny images (tracking pixels) by looking for width/height hints.
 */
export function extractCoverImage(html: string): string | null {
  // Look for <img src="..."> tags
  const imgRegex = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi
  let match: RegExpExecArray | null
  while ((match = imgRegex.exec(html)) !== null) {
    const src = match[1]
    const tag = match[0]
    // Skip tracking pixels and tiny images
    if (/width\s*[:=]\s*["']?[01](?:px)?["']?/i.test(tag)) continue
    if (/height\s*[:=]\s*["']?[01](?:px)?["']?/i.test(tag)) continue
    if (src.includes('tracking') || src.includes('pixel')) continue
    // Skip data URIs that are too short (likely placeholders)
    if (src.startsWith('data:') && src.length < 200) continue
    return src
  }
  // Look for background-image in inline styles
  const bgRegex = /background-image:\s*url\(["']?([^"')]+)["']?\)/gi
  const bgMatch = bgRegex.exec(html)
  if (bgMatch) return bgMatch[1]
  return null
}

/**
 * Auto-suggest tags from HTML content based on keyword matching.
 * Returns up to 3 suggested tags from a predefined palette.
 */
export function suggestTags(html: string, title: string): string[] {
  const text = (title + ' ' + html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{[^}]*\}\}/g, '')
    .toLowerCase()

  const tagKeywords: Record<string, string[]> = {
    'AI': ['artificial intelligence', 'machine learning', 'deep learning', 'neural network', 'llm', 'gpt', 'claude', 'ai agent', 'ai model', 'transformer'],
    'Semiconductors': ['semiconductor', 'nvidia', 'nvda', 'amd', 'intel', 'tsmc', 'asml', 'broadcom', 'avgo', 'chip', 'wafer', 'fab', 'hbm'],
    'Robotics': ['robot', 'humanoid', 'figure', 'optimus', 'unitree', 'agility', 'physical ai', 'manipulation'],
    'Finance': ['stock', 'market', 'earnings', 'revenue', 'investment', 'portfolio', 'trading', 'ipo', 's&p', 'nasdaq'],
    'Dashboard': ['dashboard', 'tracker', 'chart', 'heatmap', 'sparkline', 'metrics', 'kpi'],
    'Tutorial': ['tutorial', 'guide', 'how to', 'step by step', 'getting started', 'learn'],
    'Analysis': ['analysis', 'deep dive', 'breakdown', 'comparison', 'research', 'report'],
    'Product': ['product', 'launch', 'feature', 'update', 'release', 'changelog', 'roadmap'],
    'Design': ['design', 'ui', 'ux', 'mockup', 'prototype', 'wireframe', 'layout'],
    'Startup': ['startup', 'founder', 'yc', 'y combinator', 'fundraise', 'seed', 'series'],
  }

  const matches: { tag: string; score: number }[] = []
  for (const [tag, keywords] of Object.entries(tagKeywords)) {
    let score = 0
    for (const kw of keywords) {
      const regex = new RegExp(kw, 'gi')
      const count = (text.match(regex) || []).length
      score += count
    }
    if (score > 0) matches.push({ tag, score })
  }

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((m) => m.tag)
}

/** Predefined tag palette for the tag picker */
export const TAG_PALETTE = [
  'AI', 'Semiconductors', 'Robotics', 'Finance', 'Dashboard',
  'Tutorial', 'Analysis', 'Product', 'Design', 'Startup',
  'Engineering', 'Data', 'Science', 'Opinion', 'News',
]

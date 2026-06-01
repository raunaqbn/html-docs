'use server'

/**
 * Server actions for extracting sections from a document.
 *
 * Sections are defined by headings (h1–h6) in the rendered HTML.
 * Each section spans from a heading to the next heading of the same
 * or higher level (or end of document).
 */

import * as cheerio from 'cheerio'
import { getRenderedHtml } from '@/lib/actions/documents'

export type SectionHeading = {
  /** Heading text */
  text: string
  /** Heading level (1–6) */
  level: number
  /** 0-indexed position in the heading list */
  index: number
}

/**
 * Extract all headings from a document's rendered HTML.
 */
export async function getSectionHeadings(
  documentId: string,
): Promise<SectionHeading[]> {
  const html = await getRenderedHtml(documentId)
  if (!html) return []

  const $ = cheerio.load(html)
  const headings: SectionHeading[] = []

  $('h1, h2, h3, h4, h5, h6').each((_i, el) => {
    const $el = $(el)
    const text = $el.text().trim()
    if (!text) return
    const tag = (el as { tagName?: string }).tagName?.toLowerCase() ?? 'h2'
    const level = parseInt(tag.replace('h', ''), 10)
    headings.push({ text, level, index: headings.length })
  })

  return headings
}

const MAX_SECTION_CHARS = 20_000

/**
 * Extract the content of a specific section from a document.
 * A section spans from the heading at `headingIndex` to the next
 * heading of the same or higher level (or end of document).
 *
 * Uses a text-position approach: extracts the full document text,
 * finds the heading positions, and slices between them. More robust
 * than sibling-walking for nested HTML structures.
 */
export async function getSectionContent(
  documentId: string,
  headingIndex: number,
): Promise<string> {
  const html = await getRenderedHtml(documentId)
  if (!html) return ''

  const $ = cheerio.load(html)
  const headingEls = $('h1, h2, h3, h4, h5, h6').toArray()

  // Filter to only headings with actual text content (same filter
  // as getSectionHeadings)
  const validHeadings = headingEls.filter((el) => $(el).text().trim())

  if (headingIndex < 0 || headingIndex >= validHeadings.length) return ''

  const targetEl = validHeadings[headingIndex]
  const targetTag = (targetEl as { tagName?: string }).tagName?.toLowerCase() ?? 'h2'
  const targetLevel = parseInt(targetTag.replace('h', ''), 10)

  // Find the next heading of the same or higher level after target
  let endEl: cheerio.AnyNode | null = null
  for (let i = headingIndex + 1; i < validHeadings.length; i++) {
    const elTag = (validHeadings[i] as { tagName?: string }).tagName?.toLowerCase() ?? 'h6'
    const elLevel = parseInt(elTag.replace('h', ''), 10)
    if (elLevel <= targetLevel) {
      endEl = validHeadings[i]
      break
    }
  }

  // Strategy: collect text from all elements between the target heading
  // and the end heading (or end of document). We do this by marking
  // the boundaries and extracting text.
  //
  // Simple approach: get the outer HTML of the target heading's parent
  // container, and extract text between the heading markers.
  const targetText = $(targetEl).text().trim()
  const endText = endEl ? $(endEl).text().trim() : null

  // Get all text content from the body
  const bodyText = $('body').text()

  // Find the position of the target heading text
  const startPos = bodyText.indexOf(targetText)
  if (startPos === -1) return ''

  let endPos = bodyText.length
  if (endText) {
    const foundEnd = bodyText.indexOf(endText, startPos + targetText.length)
    if (foundEnd !== -1) endPos = foundEnd
  }

  let content = bodyText.slice(startPos, endPos).trim()

  // Clean up: collapse whitespace runs
  content = content
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')

  if (content.length <= MAX_SECTION_CHARS) return content
  return content.slice(0, MAX_SECTION_CHARS) + '\n\n…[truncated]'
}

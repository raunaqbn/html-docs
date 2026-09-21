
/**
 * Vision-based PDF page to HTML conversion.
 *
 * Sends rendered page images to GPT-4o (or compatible vision model) with a
 * carefully crafted prompt that asks for faithful HTML reproduction. The model
 * returns semantic HTML+CSS that visually matches the source page.
 *
 * Each page is converted independently, then a stitching pass merges them
 * into a cohesive document (see stitch.ts).
 */

import type { RenderedPage, ExtractedPageText, VisionPageResult } from './types'
import { classifyPageSize } from './types'
import {
  OPENROUTER_CHAT_URL,
  isOpenRouterConfigured,
  openrouterHeaders,
  toOpenRouterModel,
} from '@/lib/ai/openrouter'

/** Vision model — GPT-4o handles images well and is cost-effective. */
const VISION_MODEL = toOpenRouterModel(
  process.env.OPENROUTER_VISION_MODEL?.trim() || 'gpt-4o',
  'openai',
)

/** Timeout per page conversion (2 minutes should be plenty for one page). */
const PAGE_TIMEOUT_MS = 120_000

/** Maximum pages to process in parallel. Keep low to stay under TPM limits. */
const PARALLEL_BATCH_SIZE = 2

/** Delay between batches to stay under rate limits (ms). */
const BATCH_DELAY_MS = 8_000

/** Maximum retries on rate-limit (429) or server error (5xx). */
const MAX_RETRIES = 3

/**
 * System prompt for the vision model. This is the core of the pipeline —
 * it instructs the model to reproduce the PDF page as faithful HTML.
 */
const SYSTEM_PROMPT = `You reproduce PDF pages as faithful, semantic HTML+CSS.
Your output must visually match the source image as closely as possible.

Rules:
- Use semantic HTML: h1-h6, p, table, figure, blockquote, ul/ol, section, aside, etc.
- Reproduce the exact visual layout: column count, spacing, alignment, indentation
- Preserve ALL text verbatim — do not summarize, rewrite, omit, or paraphrase anything
- For math/equations: use Unicode characters and HTML entities where possible (superscripts, subscripts, Greek letters, fractions). For complex display equations, describe them in a <div class="equation"> with the equation content as close to the original as you can get using text.
- For figures/charts/images: output a <figure> with a <div class="figure-placeholder" data-figure="FIGURE_N"> placeholder and include any caption text in a <figcaption>. Number figures sequentially starting from 1 on each page.
- Tables must reproduce the exact cell structure, merged cells, headers, and content
- Use CSS Grid or Flexbox for multi-column layouts (e.g., two-column academic papers)
- All styles must be in a single <style> block at the top of your output
- Typography: match the source font style (serif body, sans headings, or vice versa), relative size ratios, weight, and color as closely as possible
- Use system font stacks: Georgia/serif for serif text, system-ui/sans-serif for sans text
- Preserve visual hierarchy: section numbers, heading levels, caption styling
- For headers/footers (page numbers, running titles): omit them — they will be stripped
- No external dependencies. No JavaScript. No remote fonts. No images (use placeholders).
- Do NOT wrap output in markdown fences. Return raw HTML only.
- Output only the <style> block and body content — no <!doctype>, <html>, <head>, or <body> tags.`

/**
 * Convert a batch of rendered PDF pages to HTML using GPT-4o vision.
 *
 * Pages are processed in parallel batches of PARALLEL_BATCH_SIZE.
 * Failed pages return null and should fall back to text extraction.
 */
export async function convertPagesToHtml(
  renderedPages: RenderedPage[],
  extractedTexts: ExtractedPageText[],
  totalPages: number,
  onProgress?: (pagesProcessed: number) => void,
): Promise<(VisionPageResult | null)[]> {
  if (!isOpenRouterConfigured()) {
    throw new Error('OPENROUTER_API_KEY is not configured.')
  }

  const textByPage = new Map(extractedTexts.map(t => [t.number, t.paragraphs]))
  const results: (VisionPageResult | null)[] = new Array(renderedPages.length).fill(null)
  let processed = 0

  // Process in batches with delay between each to respect rate limits
  for (let i = 0; i < renderedPages.length; i += PARALLEL_BATCH_SIZE) {
    // Delay between batches (skip before the first batch)
    if (i > 0) await sleep(BATCH_DELAY_MS)

    const batch = renderedPages.slice(i, i + PARALLEL_BATCH_SIZE)
    const batchResults = await Promise.allSettled(
      batch.map(page => convertSinglePage(page, textByPage.get(page.number) ?? [], totalPages, 0))
    )

    for (let j = 0; j < batchResults.length; j++) {
      const result = batchResults[j]
      if (result.status === 'fulfilled' && result.value) {
        results[i + j] = result.value
      } else if (result.status === 'rejected') {
        console.error(`[pdf-vision] Page ${batch[j].number} failed:`, result.reason)
      }
      processed++
    }

    onProgress?.(processed)
  }

  return results
}

/**
 * Convert a single rendered page to HTML via GPT-4o vision.
 */
async function convertSinglePage(
  page: RenderedPage,
  textParagraphs: string[],
  totalPages: number,
  attempt = 0,
): Promise<VisionPageResult | null> {
  const pageSize = classifyPageSize(page.widthPt, page.heightPt)
  const pageSizeLabel = pageSize === 'custom'
    ? `${Math.round(page.widthPt)}pt × ${Math.round(page.heightPt)}pt`
    : pageSize.toUpperCase()

  // Include extracted text as a reference for the vision model to cross-check
  const textReference = textParagraphs.length > 0
    ? `\n\nExtracted text reference (for accuracy cross-check, may have OCR errors):\n${textParagraphs.slice(0, 100).join('\n')}`
    : ''

  const base64Png = page.png.toString('base64')

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
    body: JSON.stringify({
      model: VISION_MODEL,
      max_completion_tokens: 16000,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            {
              type: 'image_url',
              image_url: {
                url: `data:image/png;base64,${base64Png}`,
                detail: 'high',
              },
            },
            {
              type: 'text',
              text: `Page ${page.number} of ${totalPages}. Page size: ${pageSizeLabel}. Dimensions: ${page.widthPt}pt × ${page.heightPt}pt.${textReference}`,
            },
          ],
        },
      ],
    }),
  })

  if (!response.ok) {
    const details = await response.text().catch(() => '')
    console.error(`[pdf-vision] OpenAI error for page ${page.number}:`, response.status, details.slice(0, 500))
    // Retry with exponential backoff on 429 (rate limit) or 500+
    if ((response.status === 429 || response.status >= 500) && attempt < MAX_RETRIES) {
      const backoff = Math.min(5000 * Math.pow(2, attempt), 30_000)
      console.log(`[pdf-vision] Page ${page.number} retry ${attempt + 1}/${MAX_RETRIES} after ${backoff}ms`)
      await sleep(backoff)
      return convertSinglePage(page, textParagraphs, totalPages, attempt + 1)
    }
    return null
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const content = payload.choices?.[0]?.message?.content
  if (!content) {
    console.error(`[pdf-vision] Empty response for page ${page.number}`)
    return null
  }

  // Clean up: strip markdown fences if the model wraps them
  let html = content.trim()
  if (html.startsWith('```html')) html = html.slice(7)
  else if (html.startsWith('```')) html = html.slice(3)
  if (html.endsWith('```')) html = html.slice(0, -3)
  html = html.trim()

  // Extract figure placeholder IDs
  const figurePlaceholders: string[] = []
  const figureRegex = /data-figure="(FIGURE_\d+)"/g
  let match
  while ((match = figureRegex.exec(html)) !== null) {
    figurePlaceholders.push(match[1])
  }

  return {
    number: page.number,
    html,
    figurePlaceholders,
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

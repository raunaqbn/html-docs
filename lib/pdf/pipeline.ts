
/**
 * Vision-based PDF import pipeline orchestrator.
 *
 * Replaces the old text-extraction + AI-redesign pipeline with a
 * page-by-page visual approach:
 *
 * 1. Render each PDF page to a high-DPI PNG
 * 2. Extract text + images with the existing pdfjs pipeline (as fallback/reference)
 * 3. Send page images to GPT-4o vision for faithful HTML reproduction
 * 4. Stitch per-page HTMLs into a single cohesive document
 * 5. Replace figure placeholders with hosted image URLs
 *
 * The result is HTML that visually matches the original PDF — layout,
 * typography, columns, tables, and all.
 */

import { renderPdfPages } from './render'
import { extractPdf } from './extract'
import { convertPagesToHtml } from './vision-convert'
import { stitchPages } from './stitch'
import type { ExtractedPageText, VisionPageResult } from './types'

interface VisionPipelineResult {
  /** The final stitched HTML document. */
  html: string
  /** Document title (from PDF metadata or first heading). */
  title: string
  /** Whether the PDF was truncated. */
  truncated: boolean
  /** Number of pages successfully converted via vision. */
  visionPages: number
  /** Number of pages that fell back to text extraction. */
  fallbackPages: number
  /** Total pages in the PDF. */
  totalPages: number
}

interface VisionPipelineOptions {
  /** Override title (from user input). */
  customTitle?: string
  /** Callback for progress updates. */
  onProgress?: (step: string, detail?: string) => void
  /** Image upload function — uploads a PNG buffer and returns a public URL. */
  uploadImage: (png: Buffer) => Promise<{ ok: true; url: string } | { ok: false; error: string }>
}

/**
 * Run the full vision-based PDF import pipeline.
 */
export async function visionPdfPipeline(
  pdfData: Uint8Array,
  options: VisionPipelineOptions,
): Promise<VisionPipelineResult> {
  const { customTitle, onProgress, uploadImage } = options

  // --- Step 1: Parse metadata and render pages to PNG ---
  onProgress?.('rendering', 'Rendering PDF pages...')

  let rendered
  try {
    rendered = await renderPdfPages(pdfData)
  } catch (error) {
    console.error('[pdf-vision-pipeline] Rendering failed, falling back to text-only:', error)
    // If rendering fails entirely (no canvas), fall back to null
    rendered = null
  }

  // --- Step 2: Extract text + images with existing pipeline ---
  onProgress?.('extracting', 'Extracting text and figures...')

  const extracted = await extractPdf(pdfData)
  const totalPages = extracted.pages.length + (extracted.truncated ? 1 : 0)
  const title =
    customTitle ||
    extracted.title ||
    'Imported PDF'

  // Build text reference for vision model
  const extractedTexts: ExtractedPageText[] = extracted.pages.map(page => ({
    number: page.number,
    paragraphs: page.paragraphs,
  }))

  // --- Step 3: Upload extracted images ---
  onProgress?.('extracting', 'Processing figures...')

  const allImages = extracted.pages.flatMap(page => page.images)
  const figureUrls = new Map<string, string>()
  let figureIndex = 1

  // Upload all extracted images in parallel
  const imageUploads = await Promise.allSettled(
    allImages.map(async (image) => {
      try {
        const result = await uploadImage(image.png)
        if (result.ok) {
          return { image, url: result.url }
        }
        return null
      } catch {
        return null
      }
    })
  )

  for (const upload of imageUploads) {
    if (upload.status === 'fulfilled' && upload.value) {
      figureUrls.set(`FIGURE_${figureIndex}`, upload.value.url)
      figureIndex++
    }
  }

  // --- Step 4: Vision conversion ---
  let visionResults: (VisionPageResult | null)[] = []
  let visionPageCount = 0

  if (rendered && rendered.pages.length > 0) {
    onProgress?.('converting', `Converting pages with AI vision (${rendered.pages.length} pages)...`)

    let pagesConverted = 0
    visionResults = await convertPagesToHtml(
      rendered.pages,
      extractedTexts,
      totalPages,
      (processed) => {
        pagesConverted = processed
        onProgress?.('converting', `Converting page ${processed} of ${rendered!.pages.length}...`)
      },
    )

    visionPageCount = visionResults.filter(r => r !== null).length
  }

  // --- Step 5: Build fallback pages for any that failed vision conversion ---
  const fallbackPages = new Map<number, string>()
  const renderedPageNums = new Set(rendered?.pages.map(p => p.number) ?? [])

  for (const page of extracted.pages) {
    const hasVisionResult = visionResults.some(r => r?.number === page.number)
    if (!hasVisionResult) {
      // Build a simple HTML representation from extracted text + images
      const parts: string[] = []
      for (const para of page.paragraphs) {
        parts.push(`<p>${escapeHtml(para)}</p>`)
      }
      // Include any extracted images for this page
      for (const image of page.images) {
        const figKey = [...figureUrls.entries()].find(([, url]) => {
          // Match by checking if this image was uploaded
          return allImages.indexOf(image) !== -1
        })?.[0]
        if (figKey) {
          const url = figureUrls.get(figKey)
          if (url) {
            parts.push(`<figure><img src="${escapeHtml(url)}" alt="Figure from page ${page.number}" style="max-width: 100%; height: auto;" /></figure>`)
          }
        }
      }
      if (parts.length > 0) {
        fallbackPages.set(page.number, parts.join('\n'))
      }
    }
  }

  // --- Step 6: Stitch everything together ---
  onProgress?.('stitching', 'Assembling document...')

  const pageInfos = rendered?.pageInfos ?? extracted.pages.map(p => ({
    number: p.number,
    widthPt: 612, // default to letter
    heightPt: 792,
  }))

  // Ensure we have a result entry for every page
  const allPageResults: (VisionPageResult | null)[] = []
  for (let i = 0; i < extracted.pages.length; i++) {
    const pageNum = i + 1
    const visionResult = visionResults.find(r => r?.number === pageNum)
    allPageResults.push(visionResult ?? null)
  }

  const html = stitchPages(allPageResults, fallbackPages, {
    title,
    pageInfos,
    figureUrls,
    truncated: extracted.truncated || (rendered?.truncated ?? false),
  })

  const fallbackPageCount = fallbackPages.size

  return {
    html,
    title,
    truncated: extracted.truncated,
    visionPages: visionPageCount,
    fallbackPages: fallbackPageCount,
    totalPages: extracted.pages.length,
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}


/**
 * Render PDF pages to PNG images using pdfjs-dist + @napi-rs/canvas.
 *
 * This module handles the visual rendering step of the PDF vision pipeline.
 * Each page is rendered at 2x scale (for GPT-4o vision quality) and returned
 * as a PNG buffer. Falls back gracefully if canvas rendering fails for a
 * specific page.
 */

import type { RenderedPage, PdfPageInfo } from './types'

// Polyfill Promise.withResolvers for Node < 22 (same as extract.ts)
if (typeof (Promise as { withResolvers?: unknown }).withResolvers !== 'function') {
  ;(Promise as unknown as { withResolvers: <T>() => unknown }).withResolvers = function withResolvers<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }
}

/** Maximum pages to render. Vision API calls are expensive; cap generously. */
const MAX_RENDER_PAGES = 60

/**
 * Render scale factor. 2x gives ~1200-1700px wide images for standard
 * page sizes, which is the sweet spot for GPT-4o vision: enough detail
 * for text and layout, not so large that token costs explode.
 */
const DEFAULT_SCALE = 2.0

/** Maximum rendered dimension (either axis) to prevent memory blowout. */
const MAX_RENDERED_DIM = 3000

/**
 * Render all pages of a PDF to PNG images.
 *
 * @param pdfData - Raw PDF bytes
 * @param scale - Render scale factor (default 2.0)
 * @returns Array of rendered pages with PNG buffers and metadata
 */
export async function renderPdfPages(
  pdfData: Uint8Array,
  scale: number = DEFAULT_SCALE,
): Promise<{ pages: RenderedPage[]; pageInfos: PdfPageInfo[]; truncated: boolean }> {
  let canvasModule: typeof import('@napi-rs/canvas') | null = null
  try {
    canvasModule = await import('@napi-rs/canvas')
  } catch (error) {
    console.error('[pdf-render] @napi-rs/canvas not available:', error)
    throw new Error(
      'Canvas rendering is not available in this environment. ' +
      'Install @napi-rs/canvas for server-side PDF page rendering.'
    )
  }

  // Pre-load pdfjs worker — same workaround as extract.ts.
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    try {
      ;(globalThis as Record<string, unknown>).pdfjsWorker = await import(
        'pdfjs-dist/legacy/build/pdf.worker.mjs'
      )
    } catch {}
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')

  const loadingTask = pdfjs.getDocument({
    data: pdfData,
    useSystemFonts: true,
    isEvalSupported: false,
    disableFontFace: true,
  })
  const doc = await loadingTask.promise

  const pageCount = doc.numPages
  const pagesToRender = Math.min(pageCount, MAX_RENDER_PAGES)
  const truncated = pageCount > pagesToRender

  const pageInfos: PdfPageInfo[] = []
  const pages: RenderedPage[] = []

  for (let pageNum = 1; pageNum <= pagesToRender; pageNum++) {
    const page = await doc.getPage(pageNum)
    const baseViewport = page.getViewport({ scale: 1.0 })

    const info: PdfPageInfo = {
      number: pageNum,
      widthPt: baseViewport.width,
      heightPt: baseViewport.height,
    }
    pageInfos.push(info)

    try {
      // Compute effective scale, capping the rendered size
      let effectiveScale = scale
      const rawWidth = baseViewport.width * scale
      const rawHeight = baseViewport.height * scale
      if (rawWidth > MAX_RENDERED_DIM || rawHeight > MAX_RENDERED_DIM) {
        effectiveScale = MAX_RENDERED_DIM / Math.max(baseViewport.width, baseViewport.height)
      }

      const viewport = page.getViewport({ scale: effectiveScale })
      const pxWidth = Math.round(viewport.width)
      const pxHeight = Math.round(viewport.height)

      const canvas = canvasModule.createCanvas(pxWidth, pxHeight)
      const context = canvas.getContext('2d')

      // pdfjs render expects a CanvasRenderingContext2D-like object.
      // @napi-rs/canvas is compatible.
      await page.render({
        canvasContext: context as unknown as CanvasRenderingContext2D,
        viewport,
      }).promise

      const png = canvas.toBuffer('image/png')

      pages.push({
        ...info,
        png: Buffer.from(png),
        pxWidth,
        pxHeight,
      })
    } catch (error) {
      console.error(`[pdf-render] Failed to render page ${pageNum}:`, error)
      // Skip this page — the vision pipeline will fall back to text extraction
    } finally {
      page.cleanup()
    }
  }

  await doc.cleanup()
  await loadingTask.destroy()

  return { pages, pageInfos, truncated }
}

/**
 * Render a single page by number. Useful for re-rendering a failed page
 * at a different scale.
 */
export async function renderSinglePage(
  pdfData: Uint8Array,
  pageNumber: number,
  scale: number = DEFAULT_SCALE,
): Promise<RenderedPage | null> {
  const result = await renderPdfPages(pdfData, scale)
  return result.pages.find(p => p.number === pageNumber) ?? null
}

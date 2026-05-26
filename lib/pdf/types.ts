/**
 * Shared types for the PDF vision pipeline.
 *
 * The pipeline renders each PDF page to a PNG, sends it to GPT-4o vision
 * for faithful HTML reproduction, then stitches per-page HTMLs into a
 * single cohesive document.
 */

export interface PdfPageInfo {
  /** 1-based page number. */
  number: number
  /** Width in PDF points (1pt = 1/72in). */
  widthPt: number
  /** Height in PDF points. */
  heightPt: number
}

export interface RenderedPage extends PdfPageInfo {
  /** PNG image of the rendered page. */
  png: Buffer
  /** Rendered image width in pixels. */
  pxWidth: number
  /** Rendered image height in pixels. */
  pxHeight: number
}

export interface ExtractedPageText {
  /** 1-based page number. */
  number: number
  /** Paragraph blocks of plain text, in reading order. */
  paragraphs: string[]
}

export interface VisionPageResult {
  /** 1-based page number. */
  number: number
  /** HTML fragment for this page (body content only, no <html>/<head>). */
  html: string
  /** Figure placeholder IDs found in the HTML, e.g. ["FIGURE_1", "FIGURE_2"]. */
  figurePlaceholders: string[]
}

export interface PdfImportJob {
  id: string
  userId: string
  documentId: string | null
  storagePath: string
  status: 'pending' | 'rendering' | 'extracting' | 'converting' | 'stitching' | 'complete' | 'failed'
  currentStep: string
  pagesTotal: number
  pagesProcessed: number
  error: string | null
}

/** Detected page size classification. */
export type PageSizeLabel = 'letter' | 'a4' | 'legal' | 'custom'

export function classifyPageSize(widthPt: number, heightPt: number): PageSizeLabel {
  // Tolerances for common page sizes (within 5pt)
  const isClose = (a: number, b: number) => Math.abs(a - b) < 5
  if (isClose(widthPt, 612) && isClose(heightPt, 792)) return 'letter'
  if (isClose(widthPt, 595) && isClose(heightPt, 842)) return 'a4'
  if (isClose(widthPt, 612) && isClose(heightPt, 1008)) return 'legal'
  return 'custom'
}

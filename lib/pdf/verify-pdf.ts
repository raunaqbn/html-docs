import 'server-only'
import { extractPdf } from './extract'

/**
 * Read-the-PDF-back verification.
 *
 * After any render tier succeeds we read the produced PDF back and confirm it
 * actually contains the document — the page count is sane and the key source
 * text made it through. This catches a converter that "succeeds" but drops
 * content (a common limited-CSS-engine failure) before we report success.
 *
 * `renderPreview` additionally rasterizes pages to PNGs (via the import
 * pipeline's canvas renderer) so a caller/agent can *visually* verify layout
 * and colors — matching the "read the PDF back to visually verify" step.
 */

export interface PdfVerification {
  ok: boolean
  pages: number
  /** Source snippets that were expected but not found in the PDF text. */
  missing: string[]
}

/** Normalize text for a forgiving substring match (whitespace/case-insensitive). */
function norm(s: string): string {
  return s.replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Verify a rendered PDF contains the expected content.
 *
 * @param pdf          the rendered PDF bytes
 * @param expectSnippets short plain-text snippets pulled from the source that
 *                       should appear in the PDF (e.g. the title + a few
 *                       headings). A snippet counts as present if its
 *                       whitespace-normalized form is a substring of the PDF's
 *                       extracted text.
 */
export async function verifyPdf(
  pdf: Buffer,
  expectSnippets: string[],
): Promise<PdfVerification> {
  let pages = 0
  let text = ''
  try {
    const extracted = await extractPdf(new Uint8Array(pdf))
    pages = extracted.pages.length
    text = norm(extracted.pages.flatMap((p) => p.paragraphs).join(' '))
  } catch {
    // Unreadable PDF → treat as a failed render so the cascade falls through.
    return { ok: false, pages: 0, missing: expectSnippets }
  }

  const missing = expectSnippets
    .map((s) => norm(s))
    .filter((s) => s.length >= 3 && !text.includes(s))

  return { ok: pages >= 1 && missing.length === 0, pages, missing }
}

/**
 * Rasterize a PDF's pages to PNG buffers for visual inspection.
 * Bounded to `maxPages` to stay inside the serverless memory/time budget.
 */
export async function renderPreview(
  pdf: Buffer,
  maxPages = 3,
): Promise<Buffer[]> {
  const { renderPdfPages } = await import('./render')
  const { pages } = await renderPdfPages(new Uint8Array(pdf))
  return pages.slice(0, maxPages).map((p) => p.png)
}

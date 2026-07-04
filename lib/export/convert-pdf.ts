'use server'

import { renderPdf, withPrintCss } from '@/lib/pdf/render-pdf'

export type ConvertPdfResult =
  | { base64: string; filename: string }
  | { error: string }

// Server actions serialize their arguments; keep pathological payloads out
// of the Chromium render. Matches the ~1MB region-insert ceiling used
// elsewhere, with headroom for inlined styles/images.
const MAX_HTML_BYTES = 4_000_000

/**
 * Render arbitrary HTML (the /convert result) to a PDF — the same
 * Chromium + print-CSS pipeline as the in-doc "Export PDF" and the public
 * `GET /api/v1/docs/:id/pdf` route, minus the document lookup: /convert
 * hasn't saved a document yet, so the HTML comes straight from the client.
 *
 * Returns base64 (server actions can't stream a Buffer); the caller
 * decodes into a Blob and triggers the download.
 */
export async function buildPdfFromHtml(
  html: string,
  title?: string,
): Promise<ConvertPdfResult> {
  if (!html?.trim()) return { error: 'Nothing to render.' }
  if (html.length > MAX_HTML_BYTES) {
    return { error: 'Document is too large to render as a PDF.' }
  }

  const safeName =
    (title || 'converted')
      .trim()
      .replace(/[^\w\- ]+/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'converted'

  try {
    const pdfBuffer = await renderPdf(withPrintCss(html), {
      format: 'letter',
      landscape: false,
    })
    return { base64: pdfBuffer.toString('base64'), filename: `${safeName}.pdf` }
  } catch (e) {
    console.error('[convert-pdf] render failed:', e)
    return { error: 'Could not render the PDF. Please try again.' }
  }
}

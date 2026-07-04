'use server'

import { getRenderedHtml } from '@/lib/actions/documents'
import { transformToPrintEdition } from '@/lib/pdf/print-edition'
import { renderPdf, withPrintCss, type PdfFormat } from '@/lib/pdf/render-pdf'

// Matches the sibling GET /api/v1/docs/:id/pdf?edition=print route, which
// runs the exact same LLM-transform + headless-Chromium pipeline. Without
// this, the server action hosting this in-app export falls back to a much
// shorter platform default (vercel.json's functions.maxDuration only
// globs app/api/**, not server action files) and gets killed mid-render
// on documents where the pipeline takes a couple of minutes — the request
// dies silently instead of the caller's try/catch seeing a clean error.
export const maxDuration = 300

export type PrintEditionPdfResult =
  | { base64: string; filename: string }
  | { error: string }

/**
 * "Export PDF → Print edition" — the in-app counterpart to the public
 * `GET /api/v1/docs/:id/pdf?edition=print` route.
 *
 * Pipeline: rendered HTML → print-edition re-typesetting (LLM) → headless
 * Chromium → PDF bytes. Runs under the user's session (same auth surface as
 * the Google Docs export action), so the menu item works without an agent
 * key or doc token.
 *
 * Returns the PDF as base64 (server actions can't stream a Buffer to the
 * client cleanly); the caller decodes it into a Blob and triggers a
 * download. Returns `{ error }` on failure so the caller can surface a
 * toast rather than throwing.
 */
export async function buildPrintEditionPdf(
  documentId: string,
  title: string,
  opts: { format?: PdfFormat; landscape?: boolean } = {},
): Promise<PrintEditionPdfResult> {
  let sourceHtml: string
  try {
    sourceHtml = await getRenderedHtml(documentId)
  } catch (e) {
    console.error('[print-edition-pdf] getRenderedHtml threw:', e)
    return { error: 'Failed to read document content.' }
  }
  if (!sourceHtml) {
    return { error: 'Document has no renderable content (empty or unsupported type).' }
  }

  const safeTitle = (title || 'Document').trim() || 'Document'

  // Re-author into a print edition. If the transform fails, fall back to the
  // source HTML so the user still gets a usable PDF rather than an error.
  let html = sourceHtml
  try {
    const result = await transformToPrintEdition(sourceHtml, safeTitle)
    html = result.html
  } catch (e) {
    console.error('[print-edition-pdf] transform failed; using source HTML:', e)
  }

  const format: PdfFormat = opts.format ?? 'letter'
  const landscape = opts.landscape ?? false

  let pdfBuffer: Buffer
  try {
    pdfBuffer = await renderPdf(withPrintCss(html), { format, landscape })
  } catch (e) {
    console.error('[print-edition-pdf] render failed:', e)
    return { error: 'PDF generation failed. Please try again.' }
  }

  const fileSafe = safeTitle.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || 'document'
  return {
    base64: pdfBuffer.toString('base64'),
    filename: `${fileSafe}.pdf`,
  }
}

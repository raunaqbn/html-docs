import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { getRenderedHtml } from '@/lib/actions/documents'
import { renderPdf, withPrintCss } from '@/lib/pdf/render-pdf'
import { transformToPrintEdition } from '@/lib/pdf/print-edition'

export const runtime = 'nodejs'
// Print-edition mode runs an LLM re-typesetting pass before Chromium, so
// allow more headroom than the plain screen→PDF path.
export const maxDuration = 300

/**
 * GET /api/v1/docs/:id/pdf
 *
 * Renders the document to a real PDF using a headless Chromium browser.
 * Returns `application/pdf` bytes — a proper, high-fidelity PDF that
 * preserves the document's full visual styling (fonts, colors, layouts,
 * backgrounds, gradients) exactly as it appears on screen.
 *
 * Query params:
 *   ?format=letter|a4|legal  — page size (default: letter)
 *   ?landscape=1             — landscape orientation
 *   ?edition=print           — re-author the document into a typeset
 *                              "print edition" (cover, deliberate
 *                              pagination, ink-on-paper type) before
 *                              rendering, instead of printing the screen
 *                              layout as-is. Slower (runs an LLM pass).
 *   ?html=1                  — return print-ready HTML instead of PDF
 *                              (for agents that want to run their own
 *                              PDF converter); honors ?edition=print too
 *
 * Auth: same as every other v1 endpoint — agent key or doc token.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardDocRequest(req, id, 'read')
  if ('error' in guard) return guard.error
  const { document } = guard.ctx

  const rendered = await getRenderedHtml(id)
  if (!rendered) {
    return jsonError(404, 'Document content not found.')
  }

  const title = (document.title || 'Document').replace(/[^\w\s-]/g, '').trim()
  const safeTitle = title.slice(0, 80) || 'document'
  const url = new URL(req.url)

  // ?edition=print → re-author the document into a print edition first.
  // Falls back to the original HTML if the transform fails so the export
  // still produces a usable PDF rather than erroring out.
  const printEdition = url.searchParams.get('edition') === 'print'
  let html = rendered
  if (printEdition) {
    try {
      const result = await transformToPrintEdition(rendered, document.title || 'Document')
      html = result.html
    } catch (err) {
      console.error('[pdf] print-edition transform failed; using source HTML:', err)
    }
  }

  // ?html=1 → return the print-ready HTML for agents that want to run
  // their own PDF tool (wkhtmltopdf, Chrome headless, Prince, etc.)
  if (url.searchParams.get('html') === '1') {
    const accept = req.headers.get('accept') || ''
    if (accept.includes('application/json')) {
      return NextResponse.json({
        html: withPrintCss(html),
        title: document.title,
        filename: `${safeTitle}.pdf`,
      })
    }
    return new Response(withPrintCss(html), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  }

  // Parse options
  const formatParam = url.searchParams.get('format')?.toLowerCase()
  const format = (['letter', 'a4', 'legal'].includes(formatParam ?? '')
    ? formatParam!
    : 'letter') as 'letter' | 'a4' | 'legal'
  const landscape = url.searchParams.get('landscape') === '1'

  // Render PDF with headless Chromium
  let pdfBuffer: Buffer
  try {
    pdfBuffer = await renderPdf(withPrintCss(html), { format, landscape })
  } catch (err) {
    console.error('[pdf] render failed:', err)
    return jsonError(502, 'PDF generation failed. Please try again.')
  }

  return new Response(pdfBuffer, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safeTitle}.pdf"`,
      'Content-Length': String(pdfBuffer.length),
      'Cache-Control': 'no-store',
    },
  })
}

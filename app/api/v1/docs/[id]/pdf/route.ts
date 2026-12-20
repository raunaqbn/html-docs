import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { getRenderedHtml } from '@/lib/actions/documents'
import { buildPrintEdition, type PdfFormat } from '@/lib/pdf/print-edition-builder'
import { adaptForLimitedCss } from '@/lib/pdf/adapt-for-limited-css'
import { renderToPdf } from '@/lib/pdf/render-to-pdf'

export const runtime = 'nodejs'
// The cascade may fall through several engines and reads the PDF back to
// verify it, so allow generous headroom.
export const maxDuration = 300

/**
 * GET /api/v1/docs/:id/pdf
 *
 * Renders the document to a native, layout-aware PDF. A deterministic
 * "print edition" is built first (cover, table of contents, section breaks,
 * keep-together, running header/footer with page numbers via CSS Paged Media),
 * then rendered through a fidelity-ordered cascade: Chromium+Paged.js (exact),
 * then wkhtmltopdf / LibreOffice / xhtml2pdf (adapted), then a self-paginating
 * HTML fallback. Every PDF is read back and verified before it's returned.
 *
 * Query params:
 *   ?format=letter|a4|legal  — page size (default: letter)
 *   ?landscape=1             — landscape orientation
 *   ?toc=0                   — omit the generated table of contents
 *   ?html=1                  — return the self-paginating print-edition HTML
 *                              (paginates in any browser via embedded Paged.js)
 *   ?download=1              — with ?html=1, send as a file attachment
 *
 * Response headers: `X-PDF-Tier` (which engine rendered it) and
 * `X-PDF-Fidelity` (`exact` | `adapted` | `html-only`).
 *
 * Auth: agent key or doc token.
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

  const url = new URL(req.url)
  const formatParam = url.searchParams.get('format')?.toLowerCase()
  const format = (['letter', 'a4', 'legal'].includes(formatParam ?? '')
    ? formatParam!
    : 'letter') as PdfFormat
  const landscape = url.searchParams.get('landscape') === '1'
  const toc = url.searchParams.get('toc') !== '0'

  const rawTitle = document.title || 'Document'
  const safeTitle = rawTitle.replace(/[^\w\s-]/g, '').trim().slice(0, 80) || 'document'

  // Build the deterministic, layout-aware print edition (self-paginating).
  const edition = buildPrintEdition(rendered, { title: rawTitle, format, landscape, toc })

  // ?html=1 → hand back the print-edition HTML (downloadable, self-paginating).
  if (url.searchParams.get('html') === '1') {
    const download = url.searchParams.get('download') === '1'
    const accept = req.headers.get('accept') || ''
    if (accept.includes('application/json')) {
      return NextResponse.json({
        html: edition.html,
        title: document.title,
        filename: `${safeTitle}.html`,
      })
    }
    return new Response(edition.html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(download
          ? { 'Content-Disposition': `attachment; filename="${safeTitle}.html"` }
          : {}),
      },
    })
  }

  // Render through the cascade.
  const adaptedHtml = adaptForLimitedCss(rendered, { format, landscape })
  let result
  try {
    result = await renderToPdf({
      printHtml: edition.html,
      adaptedHtml,
      expectSnippets: [edition.title],
      format,
      landscape,
    })
  } catch (err) {
    console.error('[pdf] cascade failed:', err)
    return jsonError(502, 'PDF generation failed. Please try again.')
  }

  const notesHeader: Record<string, string> = result.notes.length
    ? { 'X-PDF-Notes': encodeURIComponent(result.notes.join(' ')) }
    : {}

  // No engine available → return the self-paginating HTML with guidance.
  if (!result.pdf) {
    return new Response(result.html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeTitle}.html"`,
        'Cache-Control': 'no-store',
        'X-PDF-Tier': result.tier,
        'X-PDF-Fidelity': result.fidelity,
        ...notesHeader,
      },
    })
  }

  return new Response(result.pdf, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${safeTitle}.pdf"`,
      'Content-Length': String(result.pdf.length),
      'Cache-Control': 'no-store',
      'X-PDF-Tier': result.tier,
      'X-PDF-Fidelity': result.fidelity,
      ...notesHeader,
    },
  })
}

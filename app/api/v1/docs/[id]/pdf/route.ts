import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { getRenderedHtml } from '@/lib/actions/documents'

export const maxDuration = 30

/**
 * GET /api/v1/docs/:id/pdf
 *
 * Returns the document as print-optimized HTML suitable for PDF
 * conversion. Two response modes controlled by the `Accept` header:
 *
 *   • `Accept: text/html` (default, or any browser) — returns a
 *     standalone HTML page with embedded print CSS + auto-`window.print()`
 *     script. Opening this URL in a browser immediately triggers the
 *     print/save-as-PDF dialog. The `Content-Disposition: attachment`
 *     header hints at a filename.
 *
 *   • `Accept: application/json` — returns `{ html, title }` as JSON
 *     so agents/CLIs can pipe the HTML through their own PDF tool
 *     (wkhtmltopdf, Chrome headless, Puppeteer, Prince, etc.).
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

  const html = await getRenderedHtml(id)
  if (!html) {
    return jsonError(404, 'Document content not found.')
  }

  const title = (document.title || 'Document').replace(/[^\w\s-]/g, '').trim()
  const filename = `${title.slice(0, 80) || 'document'}.pdf`

  // Check if the caller wants JSON (agents/CLIs) or HTML (browsers)
  const accept = req.headers.get('accept') || ''
  if (accept.includes('application/json')) {
    return NextResponse.json({
      html: withPrintCss(html),
      title: document.title,
      filename,
    })
  }

  // HTML response with print helpers — opening in a browser triggers
  // the print dialog automatically, and "Save as PDF" is typically the
  // default destination.
  return new Response(withPrintPage(html, document.title || 'Document'), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `inline; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}

/** Inject print-optimized CSS into the document HTML. */
function withPrintCss(html: string): string {
  const printStyle = `
<style data-html-docs-print>
  @media print {
    @page { size: auto; margin: 0.5in; }
    html, body {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    h1, h2, h3, table, figure, pre, blockquote {
      break-inside: avoid;
    }
    h1, h2, h3, h4 {
      break-after: avoid-page;
    }
    /* Hide interactive elements that don't belong in PDF */
    .sidebar, [data-sidebar-toggle], nav.sidebar,
    iframe, [data-html-docs-scroll-spy],
    [data-html-docs-slide-navigation] {
      display: none !important;
    }
    /* Ensure the main content fills the page */
    main, .content, article {
      margin: 0 !important;
      padding: 0 !important;
      max-width: 100% !important;
    }
  }
</style>`

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${printStyle}</head>`)
  }
  return printStyle + html
}

/** Wrap the document HTML in a print-ready page with auto-print. */
function withPrintPage(html: string, title: string): string {
  const printHtml = withPrintCss(html)
  const script = `
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { window.print(); }, 300);
  });
<\/script>`

  if (/<\/head>/i.test(printHtml)) {
    return printHtml.replace(/<\/head>/i, `${script}</head>`)
  }
  return script + printHtml
}

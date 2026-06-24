import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { getRenderedHtml } from '@/lib/actions/documents'

export const runtime = 'nodejs'
export const maxDuration = 60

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
 *   ?html=1                  — return print-ready HTML instead of PDF
 *                              (for agents that want to run their own
 *                              PDF converter)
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
  const safeTitle = title.slice(0, 80) || 'document'
  const url = new URL(req.url)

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

/**
 * Render HTML to PDF using headless Chromium via puppeteer-core.
 *
 * On Vercel (AWS Lambda), `@sparticuz/chromium` provides a compressed
 * Chromium binary that fits in the 50MB serverless function limit.
 * Locally, it falls back to the system Chrome installation.
 */
async function renderPdf(
  html: string,
  opts: { format: 'letter' | 'a4' | 'legal'; landscape: boolean },
): Promise<Buffer> {
  const puppeteer = await import('puppeteer-core')
  let executablePath: string

  try {
    // Production (Vercel): use @sparticuz/chromium
    const chromium = await import('@sparticuz/chromium')
    executablePath = await chromium.default.executablePath()
  } catch {
    // Local dev: use system Chrome
    const paths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium-browser',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    ]
    const { existsSync } = await import('fs')
    const found = paths.find((p) => existsSync(p))
    if (!found) {
      throw new Error(
        'No Chrome/Chromium binary found. Install Google Chrome or @sparticuz/chromium.',
      )
    }
    executablePath = found
  }

  const browser = await puppeteer.default.launch({
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--single-process',
    ],
    executablePath,
    headless: true,
  })

  try {
    const page = await browser.newPage()

    // Set a wide viewport so the document renders at its full desktop width
    await page.setViewport({ width: 1280, height: 900 })

    // Load the HTML content directly
    await page.setContent(html, {
      waitUntil: 'networkidle0',
      timeout: 30_000,
    })

    // Wait a beat for fonts and any async CSS to settle
    await new Promise((r) => setTimeout(r, 500))

    const pdfBuffer = await page.pdf({
      format: opts.format === 'letter' ? 'Letter' : opts.format === 'a4' ? 'A4' : 'Legal',
      landscape: opts.landscape,
      printBackground: true,
      margin: {
        top: '0.5in',
        right: '0.5in',
        bottom: '0.5in',
        left: '0.5in',
      },
      preferCSSPageSize: true,
    })

    return Buffer.from(pdfBuffer)
  } finally {
    await browser.close()
  }
}

/** Inject print-optimized CSS into the document HTML. */
function withPrintCss(html: string): string {
  const printStyle = `
<style data-html-docs-print>
  /* ── Force backgrounds, colors, and gradients to render in print ── */
  *, *::before, *::after {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }

  /* ── Hide interactive / on-screen-only chrome that doesn't belong in a PDF ── */
  .sidebar, [data-sidebar-toggle], nav.sidebar,
  [data-html-docs-scroll-spy],
  [data-html-docs-slide-navigation],
  [data-print-hide], .no-print, .screen-only {
    display: none !important;
  }

  /* ── Let the content use the full printable page width ── */
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff;
  }
  main, .content, article, .container, .wrap, .wrapper {
    margin: 0 auto !important;
    max-width: 100% !important;
    width: auto !important;
    box-shadow: none !important;
  }

  @media print {
    /* Page size and margins are driven by Puppeteer's page.pdf() options
       (format/landscape + a uniform margin), so we don't set @page here —
       setting CSS margins too would compound and double the gutters. */

    /* Typographic flow control — no stranded single lines. */
    p, li, blockquote, dd { orphans: 3; widows: 3; }

    /* Headings stay with the content they introduce; never strand a
       heading at the bottom of a page. */
    h1, h2, h3, h4, h5, h6 {
      break-after: avoid-page;
      break-inside: avoid;
    }
    h1 { break-before: auto; }

    /* Keep atomic blocks intact across page boundaries. */
    figure, img, svg, table, pre, blockquote,
    .card, .metric, .callout, .timeline-item,
    [data-keep-together] {
      break-inside: avoid;
    }

    /* Media never overflows the page box. */
    img, svg, canvas, video {
      max-width: 100% !important;
      height: auto !important;
    }

    /* Tables: repeat header/footer on every page, keep rows whole. */
    table { width: 100% !important; border-collapse: collapse; }
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    tr, td, th { break-inside: avoid; }

    /* Code blocks wrap instead of clipping or spilling off the page. */
    pre, code {
      white-space: pre-wrap !important;
      word-wrap: break-word !important;
      overflow-wrap: break-word !important;
    }

    /* Explicit author control: opt-in page breaks. */
    .page-break-before, [data-page-break="before"] { break-before: page; }
    .page-break-after,  [data-page-break="after"]  { break-after: page; }
    .page-break-avoid,  [data-page-break="avoid"]   { break-inside: avoid; }

    /* Collapse on-screen entrance animations so nothing renders mid-fade. */
    * { animation: none !important; transition: none !important; }
  }
</style>`

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${printStyle}</head>`)
  }
  return printStyle + html
}


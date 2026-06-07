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
  /* Hide interactive elements that don't belong in PDF */
  .sidebar, [data-sidebar-toggle], nav.sidebar,
  [data-html-docs-scroll-spy],
  [data-html-docs-slide-navigation] {
    display: none !important;
  }
  /* Ensure the main content fills the page */
  main, .content, article {
    margin: 0 auto !important;
    max-width: 100% !important;
  }
  /* Force backgrounds and colors to render */
  * {
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
  @media print {
    h1, h2, h3, table, figure, pre, blockquote {
      break-inside: avoid;
    }
    h1, h2, h3, h4 {
      break-after: avoid-page;
    }
  }
</style>`

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${printStyle}</head>`)
  }
  return printStyle + html
}

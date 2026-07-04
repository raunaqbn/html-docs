/**
 * Headless-Chromium PDF rendering — shared core.
 *
 * Extracted from app/api/v1/docs/[id]/pdf/route.ts so both the public v1 API
 * route and the in-app "Export PDF" server action render through one code
 * path (same Chromium launch, same print stylesheet, same page geometry).
 *
 * Server-only: imports puppeteer-core / @sparticuz/chromium lazily so this
 * module never gets pulled into a client bundle.
 */

export type PdfFormat = 'letter' | 'a4' | 'legal'

export interface RenderPdfOptions {
  format: PdfFormat
  landscape: boolean
}

/**
 * Render HTML to PDF using headless Chromium via puppeteer-core.
 *
 * On Vercel (AWS Lambda), `@sparticuz/chromium` provides a compressed
 * Chromium binary that fits in the 50MB serverless function limit.
 * Locally, it falls back to the system Chrome installation.
 */
export async function renderPdf(
  html: string,
  opts: RenderPdfOptions,
): Promise<Buffer> {
  const puppeteer = await import('puppeteer-core')
  let executablePath: string
  let chromiumArgs: string[] = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--single-process',
  ]
  let headlessMode: boolean | 'shell' = true

  try {
    // Production (Vercel): use @sparticuz/chromium
    const chromium = await import('@sparticuz/chromium')
    executablePath = await chromium.default.executablePath()
    // Use the package's optimized args for serverless — includes
    // --no-zygote, --disable-extensions, GPU flags, etc.
    chromiumArgs = chromium.default.args
    headlessMode = chromium.default.headless
  } catch {
    // Local dev: use system Chrome
    const paths = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/local/bin/google-chrome',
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
    args: chromiumArgs,
    executablePath,
    headless: headlessMode,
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
export function withPrintCss(html: string): string {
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

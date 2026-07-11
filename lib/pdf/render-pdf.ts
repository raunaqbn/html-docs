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
  const { executablePath, args, headless } = await resolveChromium()
  const browser = await puppeteer.default.launch({ args, executablePath, headless })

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

/**
 * Resolve the Chromium binary + launch args for this environment.
 * Production (Vercel) uses @sparticuz/chromium; locally, system Chrome.
 */
async function resolveChromium(): Promise<{
  executablePath: string
  args: string[]
  headless: boolean | 'shell'
}> {
  try {
    // Production (Vercel): use @sparticuz/chromium
    const chromium = await import('@sparticuz/chromium')
    return {
      executablePath: await chromium.default.executablePath(),
      args: chromium.default.args,
      headless: chromium.default.headless,
    }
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
    return {
      executablePath: found,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--single-process',
      ],
      headless: true,
    }
  }
}

/**
 * True when Chrome can't run in this environment (e.g. a sandboxed macOS
 * session where headless Chrome dies registering its Mach service with
 * "MachPortRendezvousServer ... Permission denied (1100)"). No flag fixes
 * this — the caller should abandon Chrome and fall down the cascade rather
 * than retry.
 */
export function isChromeEnvBlocked(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return (
    /MachPortRendezvous/i.test(msg) ||
    /Permission denied \(1100\)/i.test(msg) ||
    /Failed to launch the browser process/i.test(msg) ||
    /No Chrome\/Chromium binary found/i.test(msg)
  )
}

/**
 * Render already-print-editioned HTML to PDF, letting **Paged.js** (embedded in
 * the HTML) do the pagination in the DOM first; Chromium only writes the pages.
 *
 * Page geometry comes from the HTML's `@page` CSS (Paged.js owns margins and
 * the running-header/footer margin boxes), so we set `preferCSSPageSize` and do
 * NOT pass a puppeteer `format`/`margin` (that would double the gutters).
 */
export async function renderPdfPaged(
  html: string,
  opts: { timeoutMs?: number } = {},
): Promise<Buffer> {
  const timeoutMs = opts.timeoutMs ?? 120_000
  const puppeteer = await import('puppeteer-core')
  const { executablePath, args, headless } = await resolveChromium()
  const browser = await puppeteer.default.launch({ args, executablePath, headless })

  try {
    const page = await browser.newPage()
    await page.setViewport({ width: 1280, height: 900 })
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 60_000 })
    // Wait for Paged.js to finish fragmenting the DOM into page boxes.
    await page.waitForFunction('window.PAGED_DONE === true', { timeout: timeoutMs })
    const pdfBuffer = await page.pdf({
      printBackground: true,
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

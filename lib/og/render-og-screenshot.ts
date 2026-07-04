/**
 * Headless-Chromium OG screenshot generator.
 *
 * Renders a document's HTML in Chromium at 1200×630 (the standard OG
 * image size) and captures a screenshot of the top of the page. The
 * result is a PNG buffer that link unfurlers (WhatsApp, Telegram, Slack,
 * iMessage, X) show as the preview image.
 *
 * Falls back gracefully — callers should catch errors and serve a
 * branded card instead.
 *
 * Server-only: imports puppeteer-core / @sparticuz/chromium lazily.
 */

const OG_WIDTH = 1200
const OG_HEIGHT = 630

/**
 * Render a document's HTML to a 1200×630 OG screenshot.
 *
 * The page is set to a viewport matching the OG dimensions, the HTML is
 * loaded, and a full-viewport screenshot is captured. A thin brand
 * footer is injected at the bottom so the screenshot is clearly
 * attributed to HTML Docs even when cropped.
 */
export async function renderOgScreenshot(html: string): Promise<Buffer> {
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
    const chromium = await import('@sparticuz/chromium')
    executablePath = await chromium.default.executablePath()
    // Use the package's optimized args for serverless — includes
    // --no-zygote, --disable-extensions, GPU flags, etc.
    chromiumArgs = chromium.default.args
    headlessMode = chromium.default.headless
  } catch {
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

    // Use 2x device scale for crisp text on retina displays, rendering
    // at 600×315 CSS pixels → 1200×630 image pixels.
    await page.setViewport({
      width: 600,
      height: 315,
      deviceScaleFactor: 2,
    })

    // Wrap the document HTML with OG-specific overrides:
    // - Constrain the body to the viewport so content fills the card
    // - Prevent scrollbars
    // - Add a subtle brand footer strip
    const wrappedHtml = wrapForOgCapture(html)

    // Use 'load' instead of 'networkidle0' — documents may reference
    // external fonts/images that stall networkidle0 in serverless where
    // DNS/egress is slower. 'load' fires once the page and its inline
    // resources are ready, which is sufficient for OG previews.
    await page.setContent(wrappedHtml, {
      waitUntil: 'load',
      timeout: 15_000,
    })

    // Let fonts and images settle
    await new Promise((r) => setTimeout(r, 500))

    const screenshot = await page.screenshot({
      type: 'png',
      clip: { x: 0, y: 0, width: OG_WIDTH, height: OG_HEIGHT },
    })

    return Buffer.from(screenshot)
  } finally {
    await browser.close()
  }
}

/**
 * Wrap document HTML with styles that make the viewport look like a
 * clean document preview card rather than a scrollable web page.
 */
function wrapForOgCapture(html: string): string {
  const ogOverrides = `
<style data-og-capture>
  /* Reset for OG capture — clean, tight, no scrollbars */
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    overflow: hidden !important;
    background: #fff !important;
  }

  /* Give the content some breathing room */
  body {
    padding: 32px 40px 48px !important;
    box-sizing: border-box !important;
  }

  /* Fade out the bottom so the crop feels intentional */
  body::after {
    content: '';
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 80px;
    background: linear-gradient(transparent, rgba(255,255,255,0.95));
    pointer-events: none;
    z-index: 9998;
  }

  /* Brand attribution bar at very bottom */
  body::before {
    content: 'HTML DOCS';
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 28px;
    background: #F0DC55;
    color: rgba(21,21,19,0.8);
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 3px;
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 9999;
  }

  /* Hide interactive elements that don't belong in a preview */
  button, [role="button"], nav, .sidebar, header nav,
  [data-html-docs-scroll-spy], [data-print-hide], .no-print {
    display: none !important;
  }

  /* Force all content visible — in case of scroll-reveal or animation */
  .reveal, .fade-in, .fade-up, .scroll-reveal,
  [data-animate], [data-scroll], [data-aos] {
    opacity: 1 !important;
    transform: none !important;
    transition: none !important;
  }
</style>
`
  // Inject into <head> if present, otherwise prepend
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>${ogOverrides}`)
  }
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html([^>]*)>/i, `<html$1><head>${ogOverrides}</head>`)
  }
  return `<head>${ogOverrides}</head>\n${html}`
}

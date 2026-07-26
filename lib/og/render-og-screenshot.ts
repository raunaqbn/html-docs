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

import { launchBrowser } from '@/lib/chromium'

const OG_WIDTH = 1200
const OG_HEIGHT = 630
const DEVICE_SCALE_FACTOR = 2
const VIEWPORT_WIDTH = OG_WIDTH / DEVICE_SCALE_FACTOR
const VIEWPORT_HEIGHT = OG_HEIGHT / DEVICE_SCALE_FACTOR

/**
 * Render a document's HTML to a 1200×630 OG screenshot.
 *
 * The page is set to a viewport matching the OG dimensions, the HTML is
 * loaded, and a full-viewport screenshot is captured. A thin brand
 * footer is injected at the bottom so the screenshot is clearly
 * attributed to HTML Docs even when cropped.
 */
export async function renderOgScreenshot(html: string): Promise<Buffer> {
  const browser = await launchBrowser()

  try {
    const page = await browser.newPage()

    // Use 2x device scale for crisp text on retina displays, rendering
    // at 600×315 CSS pixels → 1200×630 image pixels.
    await page.setViewport({
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
      deviceScaleFactor: DEVICE_SCALE_FACTOR,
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
      // Screenshot dimensions are expressed in CSS pixels before the device
      // scale is applied. Capturing a 1200×630 clip here would therefore
      // produce a 2400×1260 PNG with the document stranded in its top-left
      // quarter. The viewport itself already rasterizes to exactly 1200×630.
      captureBeyondViewport: false,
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

/**
 * Server-side SPA snapshot.
 *
 * html-docs splits every document into a **shell** (HTML with
 * `{{region-key}}` placeholders) and a **regions map** (regionKey →
 * innerHTML). Every edit and comment feature depends on those regions
 * existing. The split happens at import/publish time in `parseHtml()`,
 * which walks the *static* HTML for content-bearing elements.
 *
 * Script-generated documents (React/Vue/Svelte SPAs, vanilla-JS DOM
 * builders) have no static content at parse time — just an empty root
 * `<div>` and a `<script>` bundle. `parseHtml()` finds zero regions, so
 * edit and comment are inert even though the viewer's script shim renders
 * the app correctly at view time.
 *
 * This module closes that gap: it detects the zero-region signature,
 * renders the document in headless Chromium, captures the fully rendered
 * DOM (now static content), strips the scripts, and hands it back so the
 * caller can re-parse it into real regions.
 *
 * Mirrors the existing server-side render precedents: the Tailwind
 * precompile (`lib/tailwind-compile.ts`) and the OG screenshot / PDF
 * export (`lib/og`, `lib/pdf`), which already run Chromium on Vercel.
 *
 * Server-only: the Chromium launch is imported lazily so this never gets
 * pulled into a client bundle.
 */

import { launchBrowser } from '@/lib/chromium'

/**
 * Below this region count a document is considered "empty enough" that its
 * content must be living inside its scripts rather than in static markup.
 * Enhancement scripts (Chart.js adding a canvas, Alpine.js binding
 * attributes) coexist with plenty of static regions and stay above it.
 */
const SPA_REGION_THRESHOLD = 3

/**
 * Minimum inline-script length (chars) to count as "substantial". Compact
 * agent-authored DOM builders are often only a few hundred characters, so a
 * 500-character threshold left otherwise empty runtime documents with no
 * edit/comment regions. The low-region guard below keeps ordinary enhancement
 * scripts out of this path.
 */
const SUBSTANTIAL_SCRIPT_CHARS = 80

/**
 * Whether a parsed document looks like a script-generated SPA whose content
 * needs a headless render to become editable.
 *
 * Framework-agnostic: no React/Vue/Svelte sniffing. The signature is
 * "substantial inline script(s) + almost no regions", which every
 * DOM-generating approach produces. Enhancement scripts pass through
 * untouched because their static HTML already yields many regions.
 */
export function isSpaCandidate(
  shellHtml: string,
  regions: Record<string, string>,
): boolean {
  // A small static page with enhancement JS is already editable. Taking
  // a script-free snapshot here would silently disable its interactions.
  if (Object.values(regions).some(content => content.trim())) return false

  // Inline <script> tags only (no src) — CDN <script src> libraries don't
  // themselves carry the app's content.
  const scriptMatches = shellHtml.match(
    /<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi,
  )
  if (!scriptMatches) return false

  // At least one script big enough to be an app bundle, not a shim.
  const hasSubstantialScript = scriptMatches.some((s) => {
    const content = s.replace(/<\/?script[^>]*>/gi, '').trim()
    return content.length > SUBSTANTIAL_SCRIPT_CHARS
  })
  if (!hasSubstantialScript) return false

  // Few or no regions means the content lives in the scripts.
  return Object.keys(regions).length < SPA_REGION_THRESHOLD
}

/**
 * Render `rawHtml` in headless Chromium, capture the fully rendered DOM as
 * static HTML, and strip all `<script>` tags from it.
 *
 * Returns the snapshot HTML, or `null` if Chromium can't produce one (cold
 * start failure, timeout, OOM, or an environment where Chrome can't launch).
 * On `null` the caller should fall through to the un-snapshotted path: the
 * document still renders via the viewer's script shim — it just won't have
 * edit/comment regions.
 */
export async function snapshotSpaHtml(rawHtml: string): Promise<string | null> {
  let browser: Awaited<ReturnType<typeof launchBrowser>> | null = null
  try {
    browser = await launchBrowser()
    const page = await browser.newPage()

    // Wide desktop viewport — same as the PDF path — so responsive apps
    // render their full-width layout.
    await page.setViewport({ width: 1280, height: 900 })

    // Waiting for networkidle0 inside setContent can hang for the full 30s
    // even on a self-contained page (Chrome keeps internal requests alive).
    // Load the DOM deterministically, then give network activity a short,
    // non-fatal settling window. Runtime content already rendered by inline
    // scripts is never discarded just because a font/API stays open.
    await page.setContent(rawHtml, {
      waitUntil: 'domcontentloaded',
      timeout: 15_000,
    })
    await page
      .waitForNetworkIdle({ idleTime: 400, timeout: 5_000 })
      .catch(() => {})

    // Wait a beat for async rendering (framework hydration, effects) to
    // settle — same grace period the PDF path uses.
    await new Promise((r) => setTimeout(r, 500))

    // Capture the whole rendered document, including <head> styles that the
    // app or Tailwind precompile injected.
    const rendered = await page.evaluate(
      () => document.documentElement.outerHTML,
    )

    // Strip every <script>: the content is now static markup. Left in, the
    // scripts would re-run at view time and double-render on top of the
    // captured DOM.
    const snapshot = stripAllScripts(rendered)

    return snapshot
  } catch (error) {
    console.error('[spa-snapshot] snapshot failed; falling through:', error)
    return null
  } finally {
    if (browser) {
      await browser.close().catch(() => {})
    }
  }
}

/** Remove all `<script>…</script>` and self-closing `<script/>` tags. */
function stripAllScripts(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
}

import 'server-only'
import * as cheerio from 'cheerio'
import type { PdfFormat } from './print-edition-builder'

/**
 * Adapt a rich HTML document into a copy a *limited-CSS* PDF engine
 * (xhtml2pdf and friends) can render without dropping content.
 *
 * These pure, no-native-dependency engines are the most reliable fallback when
 * Chrome is blocked/unavailable, but they don't support CSS variables, flexbox,
 * ::before/::after pseudo-elements, or web fonts. This produces a "fidelity-
 * preserved adaptation" — not pixel-perfect, but complete and readable:
 *
 *   - resolve `var(--x, fallback)` → its fallback (or a neutral default)
 *   - map the paper/ink/citron design tokens to concrete hex
 *   - force built-in fonts (Helvetica / Times) at pt sizes
 *   - drop Paged.js and interactive/screen-only chrome
 *   - add a plain `@page` for page size + margins
 *
 * Flexbox→table and ::before-bullet→<ul> rewrites are intentionally NOT
 * attempted generically (unsafe to automate); callers should surface that the
 * output is an adaptation and offer the pixel-perfect route.
 */

/** Known design tokens → concrete values (paper / ink / citron). */
const TOKEN_MAP: Record<string, string> = {
  '--bg': '#fafaf7',
  '--paper': '#fafaf7',
  '--ink': '#151513',
  '--muted': '#5b5b54',
  '--mark': '#f0dc55',
  '--accent': '#151513',
  '--border': '#e6e3da',
}

/** Replace `var(--x[, fallback])` occurrences with a concrete value. */
function resolveVars(css: string): string {
  return css.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g,
    (_m, name: string, fallback?: string) => {
      if (TOKEN_MAP[name]) return TOKEN_MAP[name]
      if (fallback && fallback.trim()) return fallback.trim()
      return 'inherit'
    },
  )
}

function pageSize(format: PdfFormat, landscape: boolean): string {
  const base = format === 'a4' ? 'A4' : format === 'legal' ? 'legal' : 'letter'
  return landscape ? `${base} landscape` : base
}

export interface AdaptOptions {
  format?: PdfFormat
  landscape?: boolean
}

/**
 * Produce the limited-CSS adaptation of a document.
 * Returns a full standalone HTML string.
 */
export function adaptForLimitedCss(
  sourceHtml: string,
  opts: AdaptOptions = {},
): string {
  const format = opts.format ?? 'letter'
  const landscape = opts.landscape ?? false

  const $ = cheerio.load(sourceHtml)

  // Drop things the engine can't run and shouldn't print.
  $('script, [data-pagedjs-polyfill]').remove()
  $(
    '.sidebar, [data-html-docs-scroll-spy], [data-html-docs-slide-navigation], [data-print-hide], .no-print, .screen-only',
  ).remove()

  // Resolve CSS variables inside every inline <style> and style="" attribute.
  $('style').each((_i, el) => {
    const $el = $(el)
    $el.text(resolveVars($el.text()))
  })
  $('[style]').each((_i, el) => {
    const $el = $(el)
    const style = $el.attr('style')
    if (style && style.includes('var(')) $el.attr('style', resolveVars(style))
  })

  // Base reset: built-in fonts, pt sizing, plain page box.
  const base = `
<style data-limited-css>
  @page { size: ${pageSize(format, landscape)}; margin: 2cm; }
  body { font-family: Helvetica, Arial, sans-serif; font-size: 11pt; line-height: 1.4; color: #151513; background: #ffffff; }
  h1, h2, h3, h4 { font-family: Times, "Times New Roman", serif; }
  code, pre { font-family: Courier, monospace; }
  img { max-width: 100%; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #e6e3da; padding: 4pt; }
</style>`

  const head = $('head').first()
  if (head.length) head.append(base)
  else $('body').prepend(base)

  return $.html()
}

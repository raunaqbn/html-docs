import 'server-only'
import * as cheerio from 'cheerio'
import { readFileSync } from 'fs'
import { createRequire } from 'module'

/**
 * Deterministic, layout-aware "print edition" builder.
 *
 * This is the piece that *identifies the page layout* the way Chrome's naive
 * print never could: it walks the rendered document, classifies blocks, and
 * emits an intentional pagination plan (cover page, table of contents, section
 * breaks, keep-together on atomic blocks, running header/footer with page
 * numbers) expressed as CSS Paged Media rules.
 *
 * The output is a self-contained HTML document with the Paged.js polyfill
 * embedded, so it paginates identically whether we render it server-side in
 * Chromium (Paged.js fragments the DOM into page boxes; Chrome only writes the
 * PDF) or the user opens it in any browser and prints (Ctrl-P → the same PDF).
 * No LLM, no network, reproducible.
 */

export type PdfFormat = 'letter' | 'a4' | 'legal'

export interface PrintEditionOptions {
  title: string
  format?: PdfFormat
  landscape?: boolean
  /** Generate a table of contents from h2/h3. Default: true. */
  toc?: boolean
  /** Start each top-level h2 on a fresh page. Default: true. */
  sectionBreaks?: boolean
  /** Embed the Paged.js polyfill so the HTML self-paginates. Default: true. */
  embedPagedjs?: boolean
}

export interface PrintEdition {
  html: string
  title: string
}

/** On-screen-only chrome that must never appear in a print edition. */
const CHROME_SELECTORS = [
  '.sidebar',
  '[data-sidebar-toggle]',
  'nav.sidebar',
  '[data-html-docs-scroll-spy]',
  '[data-html-docs-slide-navigation]',
  '[data-print-hide]',
  '.no-print',
  '.screen-only',
].join(', ')

/** Blocks that must not be split across a page boundary. */
const ATOMIC_SELECTORS = [
  'figure',
  'img',
  'svg',
  'table',
  'pre',
  'blockquote',
  '.card',
  '.metric',
  '.callout',
  '.timeline-item',
  '[data-keep-together]',
].join(', ')

let cachedPolyfill: string | null = null

/** Read and cache the Paged.js polyfill source so it can be inlined. */
function getPagedPolyfill(): string {
  if (cachedPolyfill != null) return cachedPolyfill
  const candidates: string[] = []
  try {
    const req = createRequire(import.meta.url)
    // Use the package's exported polyfill entry rather than its private
    // dist path. Newer package exports block deep resolution during Next's
    // server bundle, even though the fallback filesystem path exists.
    candidates.push(req.resolve('pagedjs/polyfill'))
  } catch {
    // require.resolve unavailable in this context — fall back to cwd paths.
  }
  candidates.push(
    `${process.cwd()}/node_modules/pagedjs/dist/paged.polyfill.min.js`,
  )
  for (const path of candidates) {
    try {
      cachedPolyfill = readFileSync(path, 'utf8')
      return cachedPolyfill
    } catch {
      // try next candidate
    }
  }
  // Degrade gracefully: no polyfill embedded → the doc still renders, just
  // without paged-media pagination (server render falls back down the cascade).
  cachedPolyfill = ''
  return cachedPolyfill
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Map a page format + orientation to a CSS `@page { size }` value. */
function pageSize(format: PdfFormat, landscape: boolean): string {
  const base = format === 'a4' ? 'A4' : format === 'legal' ? 'legal' : 'letter'
  return landscape ? `${base} landscape` : base
}

/** The print-edition stylesheet: CSS Paged Media + a paper-tuned type scale. */
function printEditionCss(format: PdfFormat, landscape: boolean): string {
  return `
<style data-print-edition>
  @page {
    size: ${pageSize(format, landscape)};
    margin: 18mm 16mm 20mm 16mm;
    @top-center { content: string(doctitle); font-size: 9pt; color: #6b6b66; }
    @bottom-right { content: counter(page) " / " counter(pages); font-size: 9pt; color: #6b6b66; }
  }
  /* Cover is a clean full page with no running header/footer. */
  @page cover { margin: 0; @top-center { content: none } @bottom-right { content: none } }
  .pe-cover { page: cover; }

  *, *::before, *::after { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }

  /* Paper-tuned type scale (ink on paper, not screen tints). */
  body.print-edition {
    background: #fff;
    color: #151513;
    font-size: 10.5pt;
    line-height: 1.5;
  }

  /* The running-header string is set from the cover title. */
  .pe-cover-title { string-set: doctitle content(text); }

  /* Pagination plan. */
  .pe-cover { break-after: page; }
  .pe-section-start { break-before: page; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; break-inside: avoid; }
  p, li, blockquote, dd { orphans: 3; widows: 3; }
  figure, img, svg, table, pre, blockquote,
  .card, .metric, .callout, .timeline-item,
  .pe-keep, [data-keep-together] { break-inside: avoid; }
  img, svg, canvas, video { max-width: 100% !important; height: auto !important; }
  table { width: 100% !important; border-collapse: collapse; }
  thead { display: table-header-group; }
  tfoot { display: table-footer-group; }
  tr, td, th { break-inside: avoid; }
  pre, code { white-space: pre-wrap !important; overflow-wrap: break-word !important; }
  * { animation: none !important; transition: none !important; }

  /* Authored hooks (kept compatible with the old withPrintCss pipeline). */
  .page-break-before, [data-page-break="before"] { break-before: page; }
  .page-break-after,  [data-page-break="after"]  { break-after: page; }
  .page-break-avoid,  [data-page-break="avoid"]  { break-inside: avoid; }

  /* Cover + TOC presentation. */
  .pe-cover { display: flex; flex-direction: column; justify-content: center; align-items: flex-start; min-height: 100vh; padding: 24mm; box-sizing: border-box; }
  .pe-cover-title { font-size: 34pt; line-height: 1.1; font-weight: 700; margin: 0; }
  .pe-cover-rule { width: 64px; height: 4px; background: #f0dc55; margin: 16px 0; }
  .pe-toc { break-after: page; }
  .pe-toc h2 { font-size: 16pt; }
  .pe-toc ol { list-style: none; padding: 0; }
  .pe-toc li { margin: 4px 0; }
  .pe-toc a { text-decoration: none; color: inherit; }
  .pe-toc a::after { content: leader('. ') target-counter(attr(href url), page); color: #6b6b66; }
  .pe-toc .pe-toc-h3 { padding-left: 1.4em; font-size: 0.95em; }
</style>`
}

/** The Paged.js loader: gate on fonts, flag completion for the renderer. */
function pagedjsScript(): string {
  const polyfill = getPagedPolyfill()
  if (!polyfill) return ''
  return `
<script>
  window.PagedConfig = {
    auto: true,
    before: function () { return (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve(); },
    after: function () { window.PAGED_DONE = true; }
  };
</script>
<script data-pagedjs-polyfill>${polyfill}</script>`
}

/**
 * Build a layout-aware print edition from a rendered document's HTML.
 *
 * Reuses the doc's own inline CSS (so its design carries onto paper) and layers
 * the print-edition stylesheet + a synthesized cover + TOC on top.
 */
export function buildPrintEdition(
  sourceHtml: string,
  opts: PrintEditionOptions,
): PrintEdition {
  const format = opts.format ?? 'letter'
  const landscape = opts.landscape ?? false
  const withToc = opts.toc ?? true
  const withSectionBreaks = opts.sectionBreaks ?? true
  const embed = opts.embedPagedjs ?? true

  const $ = cheerio.load(sourceHtml)

  // 1. Drop on-screen-only chrome.
  $(CHROME_SELECTORS).remove()

  // 2. Resolve the document title (cover + running header).
  const title =
    (opts.title || '').trim() ||
    $('title').first().text().trim() ||
    $('h1').first().text().trim() ||
    'Document'

  // 3. The content root we prepend the cover/TOC into.
  const root = $('main').first().length
    ? $('main').first()
    : $('article').first().length
      ? $('article').first()
      : $('body')

  // 4. Tag atomic blocks so they never split across a page break.
  root.find(ATOMIC_SELECTORS).addClass('pe-keep')

  // 5. Section starts: each top-level h2 begins a fresh page.
  if (withSectionBreaks) {
    root.find('h2').each((i, el) => {
      if (i === 0) return // the first section follows the cover/TOC naturally
      $(el).addClass('pe-section-start')
    })
  }

  // 6. Build the TOC from h2/h3 (assigning ids where missing).
  let tocHtml = ''
  if (withToc) {
    const entries: { id: string; text: string; level: 2 | 3 }[] = []
    root.find('h2, h3').each((i, el) => {
      const $el = $(el)
      let id = $el.attr('id')
      if (!id) {
        id = `pe-h-${i}`
        $el.attr('id', id)
      }
      const text = $el.text().trim()
      if (text) entries.push({ id, text, level: el.tagName === 'h3' ? 3 : 2 })
    })
    if (entries.length >= 2) {
      const items = entries
        .map(
          (e) =>
            `<li class="${e.level === 3 ? 'pe-toc-h3' : ''}"><a href="#${e.id}">${escapeHtml(e.text)}</a></li>`,
        )
        .join('\n')
      tocHtml = `<nav class="pe-toc"><h2>Contents</h2><ol>${items}</ol></nav>`
    }
  }

  // 7. Cover page.
  const coverHtml = `<section class="pe-cover"><h1 class="pe-cover-title">${escapeHtml(
    title,
  )}</h1><div class="pe-cover-rule"></div></section>`

  // 8. Prepend cover + TOC into the content root.
  root.prepend(coverHtml + tocHtml)

  // 9. Mark the body and inject the print CSS + Paged.js.
  $('body').addClass('print-edition')
  const head = $('head').first()
  const injection = printEditionCss(format, landscape) + (embed ? pagedjsScript() : '')
  if (head.length) {
    head.append(injection)
  } else {
    $('body').prepend(injection)
  }

  return { html: $.html(), title }
}

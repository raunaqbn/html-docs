
/**
 * Stitch per-page HTML fragments into a single cohesive document.
 *
 * The vision pipeline produces independent HTML fragments for each page.
 * This module merges them into a unified document with:
 * - A single consolidated <style> block
 * - Consistent heading hierarchy
 * - Page breaks between pages (for print fidelity)
 * - Figure placeholder replacement with actual image URLs
 * - Responsive layout adjustments
 */

import type { VisionPageResult, PdfPageInfo } from './types'
import { classifyPageSize } from './types'

interface StitchOptions {
  title: string
  pageInfos: PdfPageInfo[]
  /** Map of figure placeholder ID -> hosted image URL */
  figureUrls: Map<string, string>
  /** Whether the PDF was truncated (more pages than were processed) */
  truncated: boolean
}

/**
 * Merge per-page vision results into a single self-contained HTML document.
 */
export function stitchPages(
  pages: (VisionPageResult | null)[],
  fallbackPages: Map<number, string>,
  options: StitchOptions,
): string {
  const { title, pageInfos, figureUrls, truncated } = options

  // Detect the dominant page size for CSS @page rules
  const primaryPageInfo = pageInfos[0]
  const primaryPageSize = primaryPageInfo
    ? classifyPageSize(primaryPageInfo.widthPt, primaryPageInfo.heightPt)
    : 'letter'

  // Collect all per-page <style> blocks and body content
  const allStyles: string[] = []
  const pageContents: string[] = []

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i]
    const pageNum = i + 1

    let html: string
    if (page) {
      html = page.html
    } else if (fallbackPages.has(pageNum)) {
      html = fallbackPages.get(pageNum)!
    } else {
      // Page couldn't be processed at all
      html = `<div class="page-error"><p>Page ${pageNum} could not be processed.</p></div>`
    }

    // Extract <style> blocks from per-page HTML and namespace them
    const styleRegex = /<style[^>]*>([\s\S]*?)<\/style>/gi
    let styleMatch
    while ((styleMatch = styleRegex.exec(html)) !== null) {
      // Namespace all selectors with a page-specific class to avoid collisions
      const scopedCss = scopeStyles(styleMatch[1], `page-${pageNum}`)
      allStyles.push(scopedCss)
    }

    // Remove <style> blocks from the body content
    const bodyHtml = html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '').trim()

    // Replace figure placeholders with actual image URLs
    let processedHtml = bodyHtml
    for (const [placeholder, url] of figureUrls) {
      const placeholderRegex = new RegExp(
        `<div[^>]*class="figure-placeholder"[^>]*data-figure="${escapeRegex(placeholder)}"[^>]*>\\s*</div>`,
        'gi'
      )
      processedHtml = processedHtml.replace(
        placeholderRegex,
        `<img src="${escapeHtml(url)}" alt="${placeholder}" style="max-width: 100%; height: auto;" />`
      )
      // Also handle simpler placeholder patterns
      processedHtml = processedHtml.replace(
        new RegExp(`\\[${escapeRegex(placeholder)}\\]`, 'g'),
        `<img src="${escapeHtml(url)}" alt="${placeholder}" style="max-width: 100%; height: auto;" />`
      )
    }

    pageContents.push(
      `<section class="pdf-page page-${pageNum}" data-page="${pageNum}">\n${processedHtml}\n</section>`
    )
  }

  // Build the page size CSS
  const pageSizeCss = buildPageSizeCss(primaryPageSize, primaryPageInfo)

  // Build the consolidated document
  const consolidatedStyles = deduplicateStyles(allStyles)

  const documentHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
/* PDF Vision Pipeline — Global Document Styles */
${pageSizeCss}

* { box-sizing: border-box; }

body {
  margin: 0;
  padding: 0;
  background: #fff;
  color: #1a1a1a;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 16px;
  line-height: 1.6;
  -webkit-font-smoothing: antialiased;
}

.pdf-document {
  max-width: 900px;
  margin: 0 auto;
  padding: 2rem 2.5rem;
}

.pdf-page {
  margin-bottom: 1.5rem;
  page-break-after: always;
}

.pdf-page:last-child {
  margin-bottom: 0;
  page-break-after: auto;
}

.page-error {
  padding: 2rem;
  background: #fef3f2;
  border: 1px solid #fecaca;
  border-radius: 6px;
  color: #991b1b;
  text-align: center;
  font-style: italic;
}

/* Figure styling */
figure {
  margin: 1.5rem 0;
  text-align: center;
}

figure img {
  max-width: 100%;
  height: auto;
  border-radius: 2px;
}

figcaption {
  font-size: 0.85rem;
  color: #555;
  margin-top: 0.5rem;
  font-style: italic;
}

/* Equation styling */
.equation {
  text-align: center;
  padding: 1rem 0;
  font-style: italic;
  font-size: 1.05em;
}

/* Truncation notice */
.truncation-notice {
  padding: 1.5rem;
  margin-top: 2rem;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: 6px;
  color: #92400e;
  text-align: center;
}

/* Responsive: stack columns on narrow screens */
@media (max-width: 720px) {
  .pdf-document { padding: 1rem; }
  .two-column, [style*="grid-template-columns"] {
    display: block !important;
  }
}

/* Per-page scoped styles */
${consolidatedStyles}
</style>
</head>
<body>
<div class="pdf-document">
${pageContents.join('\n\n')}
${truncated ? '<div class="truncation-notice"><p>This document was truncated during import. Some pages at the end were not included.</p></div>' : ''}
</div>
</body>
</html>`

  return documentHtml
}

/**
 * Scope CSS selectors to a specific page class to avoid style collisions
 * between per-page outputs.
 */
function scopeStyles(css: string, pageClass: string): string {
  // Simple scoping: prefix each rule's selector with .page-N
  // This is a best-effort approach — complex selectors might need more work
  return css.replace(
    /([^{}]+)\{/g,
    (match, selectors: string) => {
      const scoped = selectors
        .split(',')
        .map((s: string) => {
          s = s.trim()
          if (!s || s.startsWith('@') || s.startsWith('from') || s.startsWith('to') || /^\d+%/.test(s)) {
            return s
          }
          // Don't double-scope if already scoped
          if (s.includes(`.${pageClass}`)) return s
          return `.${pageClass} ${s}`
        })
        .join(', ')
      return `${scoped} {`
    }
  )
}

/**
 * Deduplicate identical style rules across pages.
 */
function deduplicateStyles(styles: string[]): string {
  // For now, just concatenate. A smarter approach would parse and merge,
  // but that's an optimization for later.
  return styles.join('\n\n')
}

/**
 * Build CSS @page rules based on the detected page size.
 */
function buildPageSizeCss(pageSize: string, pageInfo?: PdfPageInfo): string {
  switch (pageSize) {
    case 'letter':
      return '@page { size: letter; margin: 1in; }'
    case 'a4':
      return '@page { size: A4; margin: 1in; }'
    case 'legal':
      return '@page { size: legal; margin: 1in; }'
    default:
      if (pageInfo) {
        const widthIn = (pageInfo.widthPt / 72).toFixed(2)
        const heightIn = (pageInfo.heightPt / 72).toFixed(2)
        return `@page { size: ${widthIn}in ${heightIn}in; margin: 0.75in; }`
      }
      return '@page { size: letter; margin: 1in; }'
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

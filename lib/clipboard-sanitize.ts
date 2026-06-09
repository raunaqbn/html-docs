/**
 * Sanitize HTML pasted from clipboard.
 *
 * Handles Google Docs, Notion, Microsoft Word, and generic browser clipboard
 * HTML. Preserves semantic structure (headings, paragraphs, lists, tables,
 * links, bold, italic, code) while stripping vendor wrappers, dangerous
 * content, inline styles, and tracking artifacts.
 */

export type ClipboardSource = 'google-docs' | 'notion' | 'word' | 'generic'

export interface SanitizeResult {
  html: string
  source: ClipboardSource
}

export function sanitizeClipboardHtml(raw: string): SanitizeResult {
  const source = detectSource(raw)
  let html = raw

  // Convert inline style formatting to semantic tags BEFORE stripping styles.
  // Word and some Google Docs content express bold/italic as inline styles
  // rather than <strong>/<em>.
  html = inlineStylesToSemantic(html)

  // Strip vendor-specific wrappers
  html = stripVendorWrappers(html, source)

  // Remove dangerous / irrelevant content
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '')
  html = html.replace(/<style[\s\S]*?<\/style>/gi, '')
  html = html.replace(/\son\w+="[^"]*"/gi, '')       // event handlers
  html = html.replace(/<meta[^>]*>/gi, '')
  html = html.replace(/<link[^>]*>/gi, '')
  html = html.replace(/<img[^>]*>/gi, '')             // strip images for v1
  html = html.replace(/<!--[\s\S]*?-->/g, '')         // HTML comments

  // Strip all inline styles
  html = html.replace(/\sstyle="[^"]*"/gi, '')

  // Strip class, id, dir, role, and data-* attributes
  html = html.replace(/\s(class|id|dir|role|data-[\w-]+)="[^"]*"/gi, '')

  // Collapse empty wrapper elements left behind
  html = collapseEmptyWrappers(html)

  // Normalize whitespace
  html = html.replace(/\n{3,}/g, '\n\n').trim()

  return { html, source }
}

/** Check if clipboard HTML contains rich content worth preserving */
export function hasRichContent(clipboardHtml: string): boolean {
  // If it only contains basic wrappers with no semantic tags, it's not worth
  // treating as rich content
  const stripped = clipboardHtml
    .replace(/<meta[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim()

  return /<(h[1-6]|ul|ol|table|blockquote|strong|em|b|i|a\s)[^>]*>/i.test(stripped)
}

// ---------------------------------------------------------------------------
// Source detection
// ---------------------------------------------------------------------------

function detectSource(html: string): ClipboardSource {
  if (
    html.includes('docs-internal-guid') ||
    html.includes('google-sheets-html-origin')
  ) {
    return 'google-docs'
  }
  if (html.includes('notion-') || html.includes('data-block-id')) {
    return 'notion'
  }
  if (
    html.includes('urn:schemas-microsoft-com:office') ||
    html.includes('MsoNormal')
  ) {
    return 'word'
  }
  return 'generic'
}

// ---------------------------------------------------------------------------
// Vendor wrapper stripping
// ---------------------------------------------------------------------------

function stripVendorWrappers(html: string, source: ClipboardSource): string {
  if (source === 'google-docs') {
    // Google Docs wraps pasted content in <b id="docs-internal-guid-...">
    html = html.replace(
      /<b[^>]*docs-internal-guid[^>]*>([\s\S]*?)<\/b>/gi,
      '$1',
    )
    // Google Sheets wrapper
    html = html.replace(
      /<google-sheets-html-origin>([\s\S]*?)<\/google-sheets-html-origin>/gi,
      '$1',
    )
  }

  if (source === 'word') {
    // Conditional comments: <!--[if gte mso 9]>...<![endif]-->
    html = html.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    // Office namespace elements: <o:p>, <v:shape>, <w:Sdt>, etc.
    html = html.replace(/<\/?o:[^>]*>/gi, '')
    html = html.replace(/<\/?v:[^>]*>/gi, '')
    html = html.replace(/<\/?w:[^>]*>/gi, '')
    html = html.replace(/<\/?m:[^>]*>/gi, '')
  }

  return html
}

// ---------------------------------------------------------------------------
// Inline style -> semantic tag conversion
// ---------------------------------------------------------------------------

function inlineStylesToSemantic(html: string): string {
  // font-weight: bold | 700-900 -> <strong>
  html = html.replace(
    /<span([^>]*)font-weight:\s*(bold|[7-9]00)([^>]*)>([\s\S]*?)<\/span>/gi,
    '<strong><span$1$3>$4</span></strong>',
  )

  // font-style: italic -> <em>
  html = html.replace(
    /<span([^>]*)font-style:\s*italic([^>]*)>([\s\S]*?)<\/span>/gi,
    '<em><span$1$2>$3</span></em>',
  )

  return html
}

// ---------------------------------------------------------------------------
// Collapse empty wrappers
// ---------------------------------------------------------------------------

function collapseEmptyWrappers(html: string): string {
  // Collapse <span> with no attributes left
  let prev = ''
  while (prev !== html) {
    prev = html
    html = html.replace(/<span>([\s\S]*?)<\/span>/gi, '$1')
  }
  // Collapse empty <p></p> and <div></div>
  html = html.replace(/<p>\s*<\/p>/gi, '')
  html = html.replace(/<div>\s*<\/div>/gi, '')

  return html
}

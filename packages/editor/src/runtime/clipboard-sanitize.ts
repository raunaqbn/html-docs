/**
 * Clipboard HTML sanitizer shared by web and desktop editors. It deliberately
 * keeps a small semantic allowlist and rebuilds tags instead of trying to
 * subtract dangerous attributes from arbitrary browser/vendor markup.
 */

export type ClipboardSource = 'google-docs' | 'notion' | 'word' | 'generic'

export interface SanitizeResult {
  html: string
  source: ClipboardSource
}

const ALLOWED_TAGS = new Set([
  'p', 'div', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'strike', 'code',
  'pre', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol',
  'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'a', 'span',
])
const VOID_TAGS = new Set(['br'])
const DANGEROUS_CONTAINERS = [
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'svg', 'math',
  'template', 'noscript',
]

export function sanitizeClipboardHtml(raw: string): SanitizeResult {
  const source = detectSource(raw)
  let html = inlineStylesToSemantic(raw)
  html = stripVendorWrappers(html, source)
  html = html.replace(/<!--[\s\S]*?-->/g, '')
  for (const tag of DANGEROUS_CONTAINERS) {
    html = html.replace(
      new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi'),
      '',
    )
  }
  html = html.replace(
    /<(?:meta|link|base|input|button|select|textarea|img)\b[^>]*\/?>/gi,
    '',
  )

  html = html.replace(
    /<(\/?)([a-z][\w:-]*)([^>]*)>/gi,
    (_full, closing: string, rawTag: string, rawAttrs: string) => {
      let tag = rawTag.toLowerCase()
      if (!ALLOWED_TAGS.has(tag)) return ''
      if (tag === 'b') tag = 'strong'
      if (tag === 'i') tag = 'em'
      if (tag === 'strike') tag = 's'
      if (closing) return VOID_TAGS.has(tag) ? '' : `</${tag}>`
      if (tag === 'a') {
        const href = readAttribute(rawAttrs, 'href')
        const title = readAttribute(rawAttrs, 'title')
        const safeHref = href && isSafeClipboardUrl(href) ? href : null
        const attrs = [
          safeHref ? `href="${escapeAttribute(safeHref)}"` : '',
          title ? `title="${escapeAttribute(title)}"` : '',
          safeHref ? 'target="_blank" rel="noopener noreferrer"' : '',
        ].filter(Boolean)
        return `<a${attrs.length ? ` ${attrs.join(' ')}` : ''}>`
      }
      if (tag === 'td' || tag === 'th') {
        const colspan = boundedIntegerAttribute(rawAttrs, 'colspan')
        const rowspan = boundedIntegerAttribute(rawAttrs, 'rowspan')
        const attrs = [
          colspan ? `colspan="${colspan}"` : '',
          rowspan ? `rowspan="${rowspan}"` : '',
        ].filter(Boolean)
        return `<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>`
      }
      return `<${tag}>`
    },
  )

  html = collapseEmptyWrappers(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { html, source }
}

/** Flatten block-level clipboard markup for insertion into one region row. */
export function flattenClipboardHtmlForRegion(html: string): string {
  return html
    .replace(/<li>/gi, '• ')
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|pre|tr)>/gi, '<br>')
    .replace(/<\/(?:td|th)>/gi, '\t')
    .replace(
      /<\/?(?:p|div|h[1-6]|ul|ol|blockquote|pre|table|thead|tbody|tfoot|tr|td|th)[^>]*>/gi,
      '',
    )
    .replace(/(?:<br>\s*){3,}/gi, '<br><br>')
    .replace(/(?:<br>\s*)+$/i, '')
}

export function hasRichContent(clipboardHtml: string): boolean {
  return /<(h[1-6]|ul|ol|table|blockquote|strong|em|b|i|a\s|code|pre)[^>]*>/i.test(
    clipboardHtml.replace(/<meta[^>]*>/gi, ''),
  )
}

export function isSafeClipboardUrl(value: string): boolean {
  const decoded = decodeHtmlEntities(value).trim().replace(/[\u0000-\u001f\u007f\s]+/g, '')
  return (
    /^(https?:|mailto:|tel:)/i.test(decoded) ||
    /^(\/|\.\/|\.\.\/|#)/.test(decoded)
  )
}

function readAttribute(attrs: string, name: string): string | null {
  const match = attrs.match(
    new RegExp(
      `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + '`' + `]+))`,
      'i',
    ),
  )
  return match ? match[1] ?? match[2] ?? match[3] ?? null : null
}

function boundedIntegerAttribute(attrs: string, name: string): number | null {
  const raw = readAttribute(attrs, name)
  const value = raw ? Number.parseInt(raw, 10) : NaN
  return Number.isInteger(value) && value > 0 && value <= 100 ? value : null
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#([0-9]+);?/g, (_, decimal) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
}

function detectSource(html: string): ClipboardSource {
  if (html.includes('docs-internal-guid') || html.includes('google-sheets-html-origin')) {
    return 'google-docs'
  }
  if (html.includes('notion-') || html.includes('data-block-id')) return 'notion'
  if (html.includes('urn:schemas-microsoft-com:office') || html.includes('MsoNormal')) {
    return 'word'
  }
  return 'generic'
}

function stripVendorWrappers(html: string, source: ClipboardSource): string {
  if (source === 'google-docs') {
    html = html.replace(/<b[^>]*docs-internal-guid[^>]*>([\s\S]*?)<\/b>/gi, '$1')
    html = html.replace(
      /<google-sheets-html-origin>([\s\S]*?)<\/google-sheets-html-origin>/gi,
      '$1',
    )
  }
  if (source === 'word') {
    html = html.replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    html = html.replace(/<\/?(?:o|v|w|m):[^>]*>/gi, '')
  }
  return html
}

function inlineStylesToSemantic(html: string): string {
  html = html.replace(
    /<span([^>]*)font-weight:\s*(bold|[7-9]00)([^>]*)>([\s\S]*?)<\/span>/gi,
    '<strong><span$1$3>$4</span></strong>',
  )
  return html.replace(
    /<span([^>]*)font-style:\s*italic([^>]*)>([\s\S]*?)<\/span>/gi,
    '<em><span$1$2>$3</span></em>',
  )
}

function collapseEmptyWrappers(html: string): string {
  let previous = ''
  while (previous !== html) {
    previous = html
    html = html.replace(/<span>([\s\S]*?)<\/span>/gi, '$1')
  }
  return html.replace(/<(?:p|div)>\s*<\/(?:p|div)>/gi, '')
}

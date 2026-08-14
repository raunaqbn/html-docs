import type { JSONContent } from '@tiptap/core'
import {
  DEFAULT_STRUCTURED_THEME,
  normalizeStructuredTheme,
  type StructuredDocumentTheme,
} from './types'
import { validateStructuredContent } from './schema'

const SAFE_COLOR = /^(#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([^)]*\)|[a-z]+)$/i
const SAFE_LENGTH = /^-?(?:\d+(?:\.\d+)?)(?:px|rem|em|%|ch|vh|vw)?$/i

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function safeUrl(value: unknown): string {
  const url = String(value ?? '').trim()
  if (!url) return ''
  if (/^(?:javascript|vbscript|file):/i.test(url)) return ''
  if (/^data:/i.test(url) && !/^data:image\//i.test(url)) return ''
  return url
}

export function sanitizeStructuredHtml(source: string): string {
  return source
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/\s+on[a-z][\w:-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /\s+(href|src|xlink:href)\s*=\s*(["'])\s*(?:javascript|vbscript):[\s\S]*?\2/gi,
      '',
    )
    .replace(/url\s*\(\s*(['"]?)\s*javascript:[^)]*\1\s*\)/gi, '')
}

export function createStructuredHtmlPreviewDocument(source: string): string {
  const sanitized = sanitizeStructuredHtml(source)
  const isSvg = /^\s*(?:<\?xml[^>]*>\s*)?<svg\b/i.test(sanitized)
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%}body{overflow:${isSvg ? 'hidden' : 'auto'}}${isSvg ? 'body>svg{display:block;width:100%;height:100%;max-width:100%;max-height:100%}' : ''}</style></head><body>${sanitized}</body></html>`
}

function safePreviewDimension(
  value: unknown,
  minimum: number,
  maximum: number,
): number | null {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) return null
  return Math.round(Math.min(maximum, Math.max(minimum, number)))
}

function renderAttributes(
  attributes: Record<string, unknown>,
  allowEmpty = false,
): string {
  return Object.entries(attributes)
    .filter(([, value]) => value !== null && value !== undefined && value !== false)
    .filter(([, value]) => allowEmpty || value !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) =>
      value === true ? ` ${name}` : ` ${name}="${escapeHtml(value)}"`,
    )
    .join('')
}

function nodeAttributes(node: JSONContent): Record<string, unknown> {
  const attrs: Record<string, unknown> = {}
  const styles: string[] = []
  if (node.attrs?.id) attrs['data-node-id'] = node.attrs.id
  if (node.attrs?.textAlign) styles.push(`text-align:${node.attrs.textAlign}`)
  const indent = Math.min(400, Math.max(0, Number(node.attrs?.indent) || 0))
  if (indent > 0) styles.push(`margin-left:${indent}px`)
  if (
    typeof node.attrs?.lineHeight === 'string' &&
    SAFE_LENGTH.test(node.attrs.lineHeight)
  ) {
    styles.push(`line-height:${node.attrs.lineHeight}`)
  }
  if (styles.length > 0) attrs.style = styles.join(';')
  return attrs
}

function renderText(node: JSONContent): string {
  let output = escapeHtml(node.text || '')
  for (const mark of node.marks || []) {
    const attrs = mark.attrs || {}
    switch (mark.type) {
      case 'bold':
        output = `<strong>${output}</strong>`
        break
      case 'italic':
        output = `<em>${output}</em>`
        break
      case 'underline':
        output = `<u>${output}</u>`
        break
      case 'strike':
        output = `<s>${output}</s>`
        break
      case 'code':
        output = `<code>${output}</code>`
        break
      case 'highlight': {
        const color =
          typeof attrs.color === 'string' && SAFE_COLOR.test(attrs.color)
            ? attrs.color
            : '#fef08a'
        output = `<mark style="background-color:${escapeHtml(color)}">${output}</mark>`
        break
      }
      case 'link': {
        const href = safeUrl(attrs.href)
        if (href) {
          output = `<a${renderAttributes({
            href,
            rel: 'noopener noreferrer',
            target: attrs.target || null,
          })}>${output}</a>`
        }
        break
      }
      case 'textStyle': {
        const declarations: string[] = []
        if (typeof attrs.color === 'string' && SAFE_COLOR.test(attrs.color)) {
          declarations.push(`color:${attrs.color}`)
        }
        if (
          typeof attrs.backgroundColor === 'string' &&
          SAFE_COLOR.test(attrs.backgroundColor)
        ) {
          declarations.push(`background-color:${attrs.backgroundColor}`)
        }
        if (typeof attrs.fontFamily === 'string') {
          declarations.push(
            `font-family:${attrs.fontFamily.replace(/[;{}<>]/g, '')}`,
          )
        }
        if (typeof attrs.fontSize === 'string' && SAFE_LENGTH.test(attrs.fontSize)) {
          declarations.push(`font-size:${attrs.fontSize}`)
        }
        if (typeof attrs.lineHeight === 'string' && SAFE_LENGTH.test(attrs.lineHeight)) {
          declarations.push(`line-height:${attrs.lineHeight}`)
        }
        if (declarations.length) {
          output = `<span style="${escapeHtml(declarations.join(';'))}">${output}</span>`
        }
        break
      }
    }
  }
  return output
}

function renderChildren(node: JSONContent): string {
  return (node.content || []).map(renderNode).join('')
}

function renderNode(node: JSONContent): string {
  const children = renderChildren(node)
  const attrs = nodeAttributes(node)
  switch (node.type) {
    case 'doc':
      return children
    case 'text':
      return renderText(node)
    case 'paragraph':
      return `<p${renderAttributes(attrs)}>${children || '<br>'}</p>`
    case 'heading': {
      const level = [1, 2, 3].includes(Number(node.attrs?.level))
        ? Number(node.attrs?.level)
        : 2
      return `<h${level}${renderAttributes(attrs)}>${children}</h${level}>`
    }
    case 'bulletList':
      return `<ul${renderAttributes(attrs)}>${children}</ul>`
    case 'orderedList':
      return `<ol${renderAttributes({
        ...attrs,
        start:
          typeof node.attrs?.start === 'number' && node.attrs.start !== 1
            ? node.attrs.start
            : null,
      })}>${children}</ol>`
    case 'listItem':
      return `<li${renderAttributes(attrs)}>${children}</li>`
    case 'taskList':
      return `<ul${renderAttributes({
        ...attrs,
        'data-type': 'taskList',
      })}>${children}</ul>`
    case 'taskItem':
      return `<li${renderAttributes({
        ...attrs,
        'data-checked': node.attrs?.checked ? 'true' : 'false',
        'data-type': 'taskItem',
      })}><input aria-hidden="true" disabled type="checkbox"${
        node.attrs?.checked ? ' checked' : ''
      }>${children}</li>`
    case 'blockquote':
      return `<blockquote${renderAttributes(attrs)}>${children}</blockquote>`
    case 'codeBlock':
      return `<pre${renderAttributes(attrs)}><code>${escapeHtml(
        extractPlainText(node, ''),
      )}</code></pre>`
    case 'hardBreak':
      return '<br>'
    case 'horizontalRule':
      return `<hr${renderAttributes(attrs)}>`
    case 'image': {
      const src = safeUrl(node.attrs?.src)
      if (!src) return ''
      return `<figure${renderAttributes(attrs)}><img${renderAttributes({
        alt: node.attrs?.alt || '',
        src,
        title: node.attrs?.title || null,
      }, true)}></figure>`
    }
    case 'callout':
      return `<aside${renderAttributes({
        ...attrs,
        'data-tone': node.attrs?.tone || 'info',
        'data-structured-callout': true,
      })}>${children}</aside>`
    case 'todo':
      return `<div${renderAttributes({
        ...attrs,
        'data-checked': node.attrs?.checked ? 'true' : 'false',
        'data-structured-todo': true,
      })}><input aria-hidden="true" disabled type="checkbox"${
        node.attrs?.checked ? ' checked' : ''
      }><span>${children}</span></div>`
    case 'video': {
      const src = safeUrl(node.attrs?.src)
      if (!src) return ''
      return `<video${renderAttributes({
        ...attrs,
        controls: true,
        poster: safeUrl(node.attrs?.poster) || null,
        src,
        title: node.attrs?.title || null,
      })}></video>`
    }
    case 'embed': {
      const src = safeUrl(node.attrs?.src)
      if (!src) return ''
      return `<div${renderAttributes({
        ...attrs,
        class: 'structured-embed',
      })}><iframe${renderAttributes({
        loading: 'lazy',
        sandbox: 'allow-forms allow-popups allow-presentation allow-same-origin',
        src,
        title: node.attrs?.title || 'Embedded content',
      })}></iframe></div>`
    }
    case 'htmlBlock':
      const previewWidth = safePreviewDimension(node.attrs?.width, 160, 1600)
      const previewHeight = safePreviewDimension(node.attrs?.height, 100, 1200)
      return `<section${renderAttributes({
        ...attrs,
        'data-structured-html': true,
        style: previewWidth
          ? `width:min(100%,${previewWidth}px)`
          : null,
      })}><iframe${renderAttributes({
        height: previewHeight,
        sandbox: true,
        srcdoc: createStructuredHtmlPreviewDocument(
          String(node.attrs?.source || ''),
        ),
        style: previewHeight ? `height:${previewHeight}px` : null,
        title: 'Sandboxed HTML or SVG',
      })}></iframe></section>`
    case 'table':
      return `<div class="table-wrapper"><table${renderAttributes(attrs)}><tbody>${children}</tbody></table></div>`
    case 'tableRow':
      return `<tr${renderAttributes(attrs)}>${children}</tr>`
    case 'tableHeader':
      return `<th${renderAttributes({
        ...attrs,
        colspan: node.attrs?.colspan || null,
        rowspan: node.attrs?.rowspan || null,
      })}>${children}</th>`
    case 'tableCell':
      return `<td${renderAttributes({
        ...attrs,
        colspan: node.attrs?.colspan || null,
        rowspan: node.attrs?.rowspan || null,
      })}>${children}</td>`
    default:
      return children
  }
}

function extractPlainText(node: JSONContent, blockSeparator = '\n'): string {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  if (node.type === 'image') return String(node.attrs?.alt || '')
  if (node.type === 'video' || node.type === 'embed') {
    return String(node.attrs?.title || node.attrs?.src || '')
  }
  if (node.type === 'htmlBlock') {
    return String(node.attrs?.source || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  }
  const value = (node.content || [])
    .map((child) => extractPlainText(child, blockSeparator))
    .join('')
  const isBlock =
    node.type !== 'doc' &&
    !['tableCell', 'tableHeader', 'tableRow', 'listItem', 'taskItem'].includes(node.type || '')
  return isBlock && value ? `${value}${blockSeparator}` : value
}

export function structuredDocumentToPlainText(content: JSONContent): string {
  return extractPlainText(validateStructuredContent(content))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function markdownText(node: JSONContent): string {
  let output = node.text || ''
  for (const mark of node.marks || []) {
    if (mark.type === 'bold') output = `**${output}**`
    if (mark.type === 'italic') output = `_${output}_`
    if (mark.type === 'strike') output = `~~${output}~~`
    if (mark.type === 'code') output = `\`${output}\``
    if (mark.type === 'link' && safeUrl(mark.attrs?.href)) {
      output = `[${output}](${safeUrl(mark.attrs?.href)})`
    }
  }
  return output
}

function renderMarkdown(node: JSONContent, depth = 0): string {
  if (node.type === 'text') return markdownText(node)
  const children = (node.content || [])
    .map((child) => renderMarkdown(child, depth + 1))
    .join('')
  switch (node.type) {
    case 'doc':
      return children.trim()
    case 'paragraph':
      return `${children}\n\n`
    case 'heading':
      return `${'#'.repeat(Math.min(3, Math.max(1, Number(node.attrs?.level) || 2)))} ${children}\n\n`
    case 'bulletList':
    case 'orderedList':
      return `${children}\n`
    case 'listItem':
      return `${'  '.repeat(Math.max(0, depth - 2))}- ${children.trim()}\n`
    case 'blockquote':
      return `${children
        .trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')}\n\n`
    case 'codeBlock':
      return `\`\`\`\n${extractPlainText(node, '')}\n\`\`\`\n\n`
    case 'hardBreak':
      return '  \n'
    case 'horizontalRule':
      return '---\n\n'
    case 'image':
      return `![${String(node.attrs?.alt || '')}](${safeUrl(node.attrs?.src)})\n\n`
    case 'callout':
      return `> ${children.trim()}\n\n`
    case 'todo':
      return `- [${node.attrs?.checked ? 'x' : ' '}] ${children.trim()}\n`
    case 'video':
    case 'embed':
      return `[${String(node.attrs?.title || node.type)}](${safeUrl(node.attrs?.src)})\n\n`
    case 'htmlBlock':
      return `${sanitizeStructuredHtml(String(node.attrs?.source || ''))}\n\n`
    case 'tableCell':
    case 'tableHeader':
      return `${children.trim()} | `
    case 'tableRow':
      return `| ${children.trim()}\n`
    default:
      return children
  }
}

export function structuredDocumentToMarkdown(content: JSONContent): string {
  return `${renderMarkdown(validateStructuredContent(content)).trim()}\n`
}

function sanitizeTheme(
  theme?: Partial<StructuredDocumentTheme> | null,
): StructuredDocumentTheme {
  const next = normalizeStructuredTheme(theme)
  const safeColor = (value: string, fallback: string) =>
    SAFE_COLOR.test(value) ? value : fallback
  return {
    pageMode: next.pageMode === 'pageless' ? 'pageless' : 'paged',
    pageBackground: safeColor(
      next.pageBackground,
      DEFAULT_STRUCTURED_THEME.pageBackground,
    ),
    contentBackground: safeColor(
      next.contentBackground,
      DEFAULT_STRUCTURED_THEME.contentBackground,
    ),
    textColor: safeColor(next.textColor, DEFAULT_STRUCTURED_THEME.textColor),
    mutedColor: safeColor(next.mutedColor, DEFAULT_STRUCTURED_THEME.mutedColor),
    accentColor: safeColor(next.accentColor, DEFAULT_STRUCTURED_THEME.accentColor),
    fontFamily: next.fontFamily.replace(/[{}<>]/g, ''),
    headingFontFamily: next.headingFontFamily.replace(/[{}<>]/g, ''),
    contentWidth: Math.min(
      1600,
      Math.max(320, Number(next.contentWidth) || DEFAULT_STRUCTURED_THEME.contentWidth),
    ),
  }
}

export function renderStructuredDocumentBody(content: JSONContent): string {
  return renderNode(validateStructuredContent(content))
}

export function compileStructuredDocument(
  content: JSONContent,
  theme?: Partial<StructuredDocumentTheme> | null,
  title = 'Untitled',
): string {
  const safeTheme = sanitizeTheme(theme)
  const body = renderStructuredDocumentBody(content)
  const layoutStyles =
    safeTheme.pageMode === 'pageless'
      ? 'html,body{background:var(--paper)}body{padding:0 24px}.structured-document{width:min(100%,1280px);min-height:100vh;margin:auto;padding:56px clamp(48px,8vw,120px);background:var(--paper);border-radius:0;box-shadow:none}'
      : 'html,body{background:var(--page)}body{padding:48px 24px}.structured-document{width:min(100%,var(--width));min-height:calc(100vh - 96px);margin:auto;padding:72px 96px;background:var(--paper);border-radius:8px;box-shadow:0 1px 2px #0000000a,0 8px 32px #0000000d}'
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
:root{color-scheme:light;--page:${safeTheme.pageBackground};--paper:${safeTheme.contentBackground};--ink:${safeTheme.textColor};--muted:${safeTheme.mutedColor};--accent:${safeTheme.accentColor};--width:${safeTheme.contentWidth}px}
*{box-sizing:border-box}html,body{margin:0;min-height:100%;color:var(--ink);font-family:${safeTheme.fontFamily}}${layoutStyles}.structured-document h1,.structured-document h2,.structured-document h3{font-family:${safeTheme.headingFontFamily};line-height:1.16;letter-spacing:-.025em}.structured-document h1{font-size:2.5rem}.structured-document h2{font-size:1.75rem}.structured-document h3{font-size:1.3rem}.structured-document p,.structured-document li{line-height:1.72}.structured-document a{color:var(--accent)}.structured-document blockquote{margin-left:0;padding-left:1.25rem;border-left:3px solid var(--accent);color:var(--muted)}.structured-document aside{margin:1.25rem 0;padding:1rem 1.15rem;border:1px solid color-mix(in srgb,var(--accent),transparent 70%);border-radius:10px;background:color-mix(in srgb,var(--accent),transparent 94%)}.structured-document pre{overflow:auto;padding:1rem;border-radius:9px;background:#1c1917;color:#fafaf9}.structured-document img,.structured-document video,.structured-document iframe{display:block;max-width:100%;border-radius:8px}.structured-document [data-structured-html]{max-width:100%}.structured-document iframe{width:100%;min-height:100px;border:1px solid #e7e5e4}.structured-document table{width:100%;border-collapse:collapse}.structured-document th,.structured-document td{padding:.65rem;border:1px solid #d6d3d1;text-align:left}.structured-document [data-structured-todo]{display:flex;gap:.65rem;align-items:flex-start}.table-wrapper{overflow-x:auto}@media(max-width:720px){body{padding:0}.structured-document{min-height:100vh;padding:40px 24px;border-radius:0;box-shadow:none}}
</style>
</head>
<body>
<main class="structured-document">${body}</main>
</body>
</html>`
}

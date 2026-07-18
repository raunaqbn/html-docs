import { load } from 'cheerio'
import type { AnyNode, Element } from 'domhandler'
import { isTag } from 'domhandler'
import { marked } from 'marked'

const MARKDOWN_ID_RE = /<!--\s*htmldocs-id:\s*([a-z0-9-]+)\s*-->/i

export function isMarkdownPath(relPath: string): boolean {
  return /\.(?:md|markdown)$/i.test(relPath)
}

export function extractMarkdownId(markdown: string): string | null {
  return markdown.match(MARKDOWN_ID_RE)?.[1] ?? null
}

export function markdownTitle(markdown: string, fallback: string): string {
  const heading = markdown.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/m)?.[1]
  return cleanInlineMarkdown(heading ?? fallback) || 'Untitled'
}

export function markdownToVaultHtml(markdown: string, fallbackTitle: string): string {
  const docId = extractMarkdownId(markdown)
  const source = markdown.replace(MARKDOWN_ID_RE, '').trim()
  const title = markdownTitle(source, fallbackTitle)
  const body = marked.parse(source, { async: false, gfm: true }) as string
  const identity = docId ? `<meta name="htmldocs-id" content="${escapeHtml(docId)}">` : ''

  return `<!doctype html><html><head><meta charset="utf-8">${identity}<title>${escapeHtml(title)}</title><style>
body{max-width:760px;margin:0 auto;padding:48px 28px 96px;background:#fff;color:#1E1B16;font:16px/1.65 system-ui,-apple-system,sans-serif}h1,h2,h3,h4,h5,h6{font-family:Georgia,serif;font-weight:400;line-height:1.2}h1{font-size:2.35rem}h2{font-size:1.7rem;border-bottom:1px solid #D8D3C7;padding-bottom:.25em}p,li{color:#4A4540}a{color:#BC5B3C}blockquote{margin-left:0;border-left:3px solid #BC5B3C;padding:.2em 1em;color:#4A4540;background:#FAF8F3}code{background:#FAF8F3;border:1px solid #D8D3C7;border-radius:4px;padding:.12em .35em}pre{overflow:auto;background:#1E1B16;color:#FAF8F3;padding:18px;border-radius:8px}pre code{border:0;background:none;padding:0}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #D8D3C7;padding:8px 12px;text-align:left}img{max-width:100%;height:auto}
</style></head><body>${body}</body></html>`
}

export function vaultHtmlToMarkdown(html: string, title: string, docId: string): string {
  const $ = load(html)
  $('script,style,noscript,link,meta,title').remove()
  const body = $('body').get(0)
  const rendered = body ? renderChildren(body.children).trim() : ''
  const withoutTitle = rendered.replace(/^#{1,6}\s+[^\n]+\n+/, '').trim()
  return `<!-- htmldocs-id: ${docId} -->\n# ${escapeMarkdown(title.trim() || 'Untitled')}\n${withoutTitle ? `\n${withoutTitle}\n` : ''}`
}

function renderChildren(nodes: AnyNode[], depth = 0): string {
  return nodes.map((node) => renderNode(node, depth)).join('')
}

function renderNode(node: AnyNode, depth = 0): string {
  if (node.type === 'text') return collapseWhitespace(node.data)
  if (!isTag(node)) return ''
  const tag = node.name.toLowerCase()
  const inner = () => renderChildren(node.children, depth)
  const inline = () => normalizeInline(inner())

  if (/^h[1-6]$/.test(tag)) return block(`${'#'.repeat(Number(tag[1]))} ${inline()}`)
  if (tag === 'p') return block(inline())
  if (tag === 'br') return '  \n'
  if (tag === 'hr') return '\n---\n\n'
  if (tag === 'strong' || tag === 'b') return wrap('**', inline())
  if (tag === 'em' || tag === 'i') return wrap('*', inline())
  if (tag === 'del' || tag === 's' || tag === 'strike') return wrap('~~', inline())
  if (tag === 'code' && parentName(node) !== 'pre') return inlineCode(textContent(node))
  if (tag === 'pre') {
    const code = childElement(node, 'code')
    const language = code?.attribs.class?.match(/language-([\w-]+)/)?.[1] ?? ''
    return `\n\`\`\`${language}\n${textContent(code ?? node).replace(/\n+$/g, '')}\n\`\`\`\n\n`
  }
  if (tag === 'a') return node.attribs.href ? `[${inline()}](${node.attribs.href})` : inline()
  if (tag === 'img') return node.attribs.src ? `![${escapeMarkdown(node.attribs.alt || 'Image')}](${node.attribs.src})` : ''
  if (tag === 'blockquote') return block(inner().trim().split('\n').map((line) => `> ${line}`).join('\n'))
  if (tag === 'ul' || tag === 'ol') return renderList(node, tag === 'ol', depth)
  if (tag === 'table') return renderTable(node)
  if (tag === 'input') return ''
  if (['div','article','aside','section','main','header','footer','nav','figure','figcaption'].includes(tag)) return block(inner())
  return inner()
}

function renderList(list: Element, ordered: boolean, depth: number): string {
  let index = 1
  const lines = list.children.filter((node): node is Element => isTag(node) && node.name === 'li').map((item) => {
    const nested = item.children.filter((node): node is Element => isTag(node) && (node.name === 'ul' || node.name === 'ol'))
    const contentNodes = item.children.filter((node) => !nested.includes(node as Element))
    const checkbox = childElement(item, 'input')
    const task = checkbox?.attribs.type === 'checkbox' ? `[${'checked' in checkbox.attribs ? 'x' : ' '}] ` : ''
    const marker = ordered ? `${index++}.` : '-'
    const line = `${'  '.repeat(depth)}${marker} ${task}${normalizeInline(renderChildren(contentNodes, depth))}\n`
    return line + nested.map((child) => renderList(child, child.name === 'ol', depth + 1)).join('')
  })
  return `${lines.join('')}\n`
}

function renderTable(table: Element): string {
  const rows: string[][] = []
  walkElements(table, (el) => {
    if (el.name !== 'tr') return
    rows.push(el.children.filter((node): node is Element => isTag(node) && (node.name === 'th' || node.name === 'td')).map((cell) => normalizeInline(renderChildren(cell.children)).replace(/\|/g, '\\|')))
  })
  if (!rows.length) return ''
  const width = Math.max(...rows.map((row) => row.length))
  const normalized = rows.map((row) => [...row, ...Array.from({ length: width - row.length }, () => '')])
  return block([normalized[0], Array.from({ length: width }, () => '---'), ...normalized.slice(1)].map((row) => `| ${row.join(' | ')} |`).join('\n'))
}

function walkElements(node: Element, visit: (element: Element) => void): void {
  for (const child of node.children) if (isTag(child)) { visit(child); walkElements(child, visit) }
}

function childElement(node: Element, name: string): Element | undefined {
  return node.children.find((child): child is Element => isTag(child) && child.name === name)
}

function parentName(node: Element): string | undefined {
  return node.parent && isTag(node.parent) ? node.parent.name : undefined
}

function textContent(node: AnyNode): string {
  if (node.type === 'text') return node.data
  return 'children' in node ? node.children.map(textContent).join('') : ''
}

function block(value: string): string { const text = value.trim(); return text ? `${text}\n\n` : '' }
function wrap(marker: string, value: string): string { return value ? `${marker}${value}${marker}` : '' }
function inlineCode(value: string): string { const fence = value.includes('`') ? '``' : '`'; return `${fence}${value.trim()}${fence}` }
function normalizeInline(value: string): string { return value.replace(/[ \t]+/g, ' ').replace(/ *\n */g, ' ').trim() }
function collapseWhitespace(value: string): string { return value.replace(/\s+/g, ' ') }
function cleanInlineMarkdown(value: string): string { return value.replace(/[*_`#>\[\]]/g, '').trim().slice(0, 120) }
function escapeMarkdown(value: string): string { return value.replace(/\\/g, '\\\\').replace(/([\[\]])/g, '\\$1') }
function escapeHtml(value: string): string { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }

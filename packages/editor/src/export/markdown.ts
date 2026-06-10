type ListContext = {
  ordered?: boolean
  index?: number
  depth?: number
}

export function htmlToMarkdown(html: string, title = 'Document'): string {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')

  doc
    .querySelectorAll('script, style, noscript, link, meta, title')
    .forEach((el) => el.remove())

  const body = doc.body
  const content = renderChildren(body).trim()
  const heading = title.trim() ? `# ${escapeText(title.trim())}` : '# Document'

  if (!content) return `${heading}\n`
  if (content.startsWith('# ')) return `${content}\n`
  return `${heading}\n\n${content}\n`
}

function renderChildren(parent: Node, context: ListContext = {}): string {
  return Array.from(parent.childNodes)
    .map((node) => renderNode(node, context))
    .filter(Boolean)
    .join('')
}

function renderNode(node: Node, context: ListContext = {}): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeText(collapseWhitespace(node.textContent ?? ''))
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()

  if (el.hidden || el.getAttribute('aria-hidden') === 'true') return ''

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const level = Number(tag.slice(1))
      return block(`${'#'.repeat(level)} ${inlineText(el)}`)
    }
    case 'p':
      return block(inlineText(el))
    case 'br':
      return '\n'
    case 'hr':
      return '\n---\n\n'
    case 'strong':
    case 'b':
      return wrapInline('**', inlineText(el))
    case 'em':
    case 'i':
      return wrapInline('*', inlineText(el))
    case 's':
    case 'strike':
    case 'del':
      return wrapInline('~~', inlineText(el))
    case 'u':
      return `<u>${inlineText(el)}</u>`
    case 'code':
      if (el.parentElement?.tagName.toLowerCase() === 'pre') return el.textContent ?? ''
      return inlineCode(el.textContent ?? '')
    case 'pre':
      return codeBlock(el.textContent ?? '')
    case 'a': {
      const href = el.getAttribute('href')?.trim()
      const label = inlineText(el) || href || ''
      return href ? `[${label}](${href})` : label
    }
    case 'img': {
      const src = el.getAttribute('src')?.trim()
      if (!src) return ''
      const alt = el.getAttribute('alt')?.trim() || 'Image'
      return `![${escapeText(alt)}](${src})`
    }
    case 'figure': {
      const rendered = renderChildren(el).trim()
      const caption = el.querySelector('figcaption')
      if (!caption) return block(rendered)
      return block(rendered.replace(inlineText(caption), '').trim() + `\n\n_${inlineText(caption)}_`)
    }
    case 'blockquote':
      return block(
        renderChildren(el)
          .trim()
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n'),
      )
    case 'ul':
      return renderList(el, false, context)
    case 'ol':
      return renderList(el, true, context)
    case 'li':
      return renderListItem(el, context)
    case 'table':
      return renderTable(el)
    case 'thead':
    case 'tbody':
    case 'tfoot':
    case 'tr':
    case 'td':
    case 'th':
      return renderChildren(el, context)
    case 'input':
      return ''
    case 'div':
      if (el.classList.contains('todo')) return block(renderTodo(el, context))
      return blockOrInline(el, context)
    case 'article':
    case 'aside':
    case 'section':
    case 'main':
    case 'header':
    case 'footer':
    case 'nav':
      return block(renderChildren(el, context).trim())
    default:
      return isInlineElement(tag) ? renderChildren(el, context) : blockOrInline(el, context)
  }
}

function renderList(list: HTMLElement, ordered: boolean, context: ListContext): string {
  let index = 1
  const depth = context.depth ?? 0
  const items = Array.from(list.children)
    .filter((child) => child.tagName.toLowerCase() === 'li')
    .map((item) => renderListItem(item as HTMLElement, { ordered, index: index++, depth }))
    .join('')
  return `${items}\n`
}

function renderListItem(item: HTMLElement, context: ListContext): string {
  const depth = context.depth ?? 0
  const indent = '  '.repeat(depth)
  const marker = context.ordered ? `${context.index ?? 1}.` : '-'
  const childBlocks = Array.from(item.children).filter((child) =>
    ['ul', 'ol'].includes(child.tagName.toLowerCase()),
  )
  const clone = item.cloneNode(true) as HTMLElement
  clone.querySelectorAll(':scope > ul, :scope > ol').forEach((child) => child.remove())

  const line = renderChildren(clone, context).trim()
  const nested = childBlocks
    .map((child) =>
      renderList(child as HTMLElement, child.tagName.toLowerCase() === 'ol', {
        depth: depth + 1,
      }),
    )
    .join('')

  return `${indent}${marker} ${line}${line ? '\n' : ''}${nested}`
}

function renderTodo(el: HTMLElement, context: ListContext): string {
  const depth = context.depth ?? 0
  const checkbox = el.querySelector('input[type="checkbox"]') as HTMLInputElement | null
  const checked = checkbox?.checked || checkbox?.hasAttribute('checked')
  const text = inlineText(el).trim()
  return `${'  '.repeat(depth)}- [${checked ? 'x' : ' '}] ${text}`
}

function renderTable(table: HTMLElement): string {
  const rows = Array.from(table.querySelectorAll('tr'))
    .map((row) =>
      Array.from(row.querySelectorAll('th, td')).map((cell) =>
        inlineText(cell as HTMLElement).replace(/\|/g, '\\|').trim(),
      ),
    )
    .filter((cells) => cells.length > 0)

  if (rows.length === 0) return ''

  const columnCount = Math.max(...rows.map((row) => row.length))
  const normalized = rows.map((row) => [
    ...row,
    ...Array.from({ length: columnCount - row.length }, () => ''),
  ])
  const header = normalized[0]
  const separator = Array.from({ length: columnCount }, () => '---')
  const body = normalized.slice(1)

  return block(
    [header, separator, ...body]
      .map((row) => `| ${row.join(' | ')} |`)
      .join('\n'),
  )
}

function blockOrInline(el: HTMLElement, context: ListContext): string {
  const rendered = renderChildren(el, context).trim()
  return rendered ? block(rendered) : ''
}

function inlineText(el: Element): string {
  return Array.from(el.childNodes)
    .map((node) => renderNode(node))
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function block(content: string): string {
  const trimmed = content.trim()
  return trimmed ? `${trimmed}\n\n` : ''
}

function codeBlock(content: string): string {
  const code = content.replace(/\n+$/g, '')
  return `\n\`\`\`\n${code}\n\`\`\`\n\n`
}

function inlineCode(content: string): string {
  const code = content.replace(/\s+/g, ' ').trim()
  const fence = code.includes('`') ? '``' : '`'
  return `${fence}${code}${fence}`
}

function wrapInline(marker: string, content: string): string {
  return content ? `${marker}${content}${marker}` : ''
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ')
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

function isInlineElement(tag: string): boolean {
  return [
    'a',
    'abbr',
    'b',
    'br',
    'button',
    'cite',
    'code',
    'em',
    'i',
    'img',
    'label',
    'mark',
    'small',
    'span',
    'strong',
    'sub',
    'sup',
    'time',
    'u',
  ].includes(tag)
}

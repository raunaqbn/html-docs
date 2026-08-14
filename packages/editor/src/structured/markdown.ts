import { MarkdownManager } from '@tiptap/markdown'
import type { JSONContent } from '@tiptap/core'
import { createStructuredExtensions, validateStructuredContent } from './schema'

export type MarkdownSourceParts = {
  frontmatter: string | null
  body: string
}

let markdownManager: MarkdownManager | null = null

function manager(): MarkdownManager {
  if (!markdownManager) {
    markdownManager = new MarkdownManager({
      extensions: createStructuredExtensions({ updateNodeIds: false }),
      markedOptions: { gfm: true, breaks: false, pedantic: false },
      indentation: { style: 'space', size: 2 },
    })
  }
  return markdownManager
}

/**
 * Split a conventional YAML frontmatter envelope from the editable Markdown
 * body. Frontmatter remains source text instead of becoming an editor node,
 * which prevents a visual edit from silently turning it into a heading/rule.
 */
export function splitMarkdownFrontmatter(source: string): MarkdownSourceParts {
  const normalized = source.replace(/^\uFEFF/, '')
  const match = normalized.match(/^(---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*)(?:\r?\n|$)/)
  if (!match) return { frontmatter: null, body: normalized }
  return {
    frontmatter: match[1].replace(/\r\n/g, '\n'),
    body: normalized.slice(match[0].length),
  }
}

export function markdownDocumentTitle(source: string, fallback = 'Untitled'): string {
  const { body } = splitMarkdownFrontmatter(source)
  const heading = body.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/m)?.[1]
  const firstLine = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !/^<!--/.test(line))
  return cleanMarkdownTitle(heading || firstLine || fallback)
}

export function markdownToStructuredContent(source: string): JSONContent {
  const { body } = splitMarkdownFrontmatter(source)
  const content = manager().parse(body.trim())
  return validateStructuredContent(content)
}

/**
 * Serialize the structured document as canonical GFM. When an original source
 * is supplied, its frontmatter envelope is retained byte-for-byte apart from
 * newline normalization; the editable body is deliberately canonicalized.
 */
export function structuredContentToMarkdown(
  content: JSONContent,
  originalSource?: string | null,
): string {
  const validated = validateStructuredContent(content)
  const body = manager().serialize(validated).trim()
  const frontmatter = originalSource
    ? splitMarkdownFrontmatter(originalSource).frontmatter
    : null
  const prefix = frontmatter ? `${frontmatter}\n\n` : ''
  return `${prefix}${body}${body ? '\n' : ''}`
}

function cleanMarkdownTitle(value: string): string {
  return (
    value
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`#>~]/g, '')
      .trim()
      .slice(0, 120) || 'Untitled'
  )
}

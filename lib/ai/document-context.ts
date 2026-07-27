/**
 * Build the document's representation for LLM calls.
 *
 * IMPORTANT: client-only. Both helpers below use `DOMParser`, a
 * browser-only API — they throw in a server action / API route.
 * Callers (CommentPanel, ChatPanel) compute the string here and
 * pass it INTO the server boundary as a body field.
 *
 * Two flavors:
 *   • getDocumentMarkdown — clean markdown for read-only AI tasks
 *     (comment answering). No region keys; the AI never needs to
 *     point at a block.
 *   • getDocumentForChat — keyed representation for the chat panel.
 *     Each editable block becomes one line: `[tag region:KEY] text…`
 *     so the model can call proposeEdits with the right key without
 *     us having to ask the user to click anything.
 */
import {
  getRenderedHtml,
  getStructuredDocumentForChat,
  getRenderedStructuredMarkdown,
} from '@/lib/actions/documents'
import { htmlToMarkdown } from '@/lib/export/markdown'

const MAX_MARKDOWN_CHARS = 120_000
const MAX_CHAT_CONTEXT_CHARS = 120_000
const MAX_BLOCK_TEXT_CHARS = 800

export async function getDocumentMarkdown(
  documentId: string,
  title: string,
): Promise<string> {
  const structuredMarkdown = await getRenderedStructuredMarkdown(documentId)
  if (structuredMarkdown) {
    return structuredMarkdown.length <= MAX_MARKDOWN_CHARS
      ? structuredMarkdown
      : `${structuredMarkdown.slice(0, MAX_MARKDOWN_CHARS)}\n\n…[truncated]`
  }

  const html = await getRenderedHtml(documentId)
  if (!html) return ''

  // Plain text (e.g. PDF-extracted text) — return directly with a title header.
  if (!html.includes('<') || !html.includes('>')) {
    const headed = `# ${title}\n\n${html}`
    if (headed.length <= MAX_MARKDOWN_CHARS) return headed
    const slice = headed.slice(0, MAX_MARKDOWN_CHARS)
    const lastBreak = slice.lastIndexOf('\n\n')
    return lastBreak > MAX_MARKDOWN_CHARS - 5_000
      ? slice.slice(0, lastBreak) + '\n\n…[truncated]'
      : slice + '\n\n…[truncated]'
  }

  const md = htmlToMarkdown(html, title)
  if (md.length <= MAX_MARKDOWN_CHARS) return md
  // Truncate at a paragraph boundary if possible so we don't cut
  // mid-sentence. Falls back to a hard slice if no boundary near.
  const slice = md.slice(0, MAX_MARKDOWN_CHARS)
  const lastBreak = slice.lastIndexOf('\n\n')
  return lastBreak > MAX_MARKDOWN_CHARS - 5_000
    ? slice.slice(0, lastBreak) + '\n\n…[truncated]'
    : slice + '\n\n…[truncated]'
}

/**
 * Build the keyed doc representation the chat model uses to identify
 * which block to edit. Walks the rendered HTML and emits one line per
 * `[data-editable-region]`, prefixed with the tag and the region key:
 *
 *   TITLE: Quarterly review draft
 *
 *   [h1 region:8c2a-…] Q3 review
 *   [p  region:f019-…] We hit revenue targets despite the platform migration.
 *   [li region:3d44-…] Closed the Acme deal
 *
 * Why text-not-HTML inside each line: the model only needs to read
 * prose to choose what to edit; the HTML it WRITES via proposeEdits
 * is its own job. Keeping inputs as plain text saves tokens and makes
 * the format scannable.
 */
export async function getDocumentForChat(
  documentId: string,
  title: string,
  editorEngine: 'regions' | 'structured' = 'regions',
  options: { maxChars?: number; maxBlockText?: number } = {},
): Promise<string> {
  const maxChars = Math.min(
    1_000_000,
    Math.max(10_000, options.maxChars ?? MAX_CHAT_CONTEXT_CHARS),
  )
  const maxBlockText = Math.min(
    20_000,
    Math.max(800, options.maxBlockText ?? MAX_BLOCK_TEXT_CHARS),
  )
  if (editorEngine === 'structured') {
    const structuredContext = await getStructuredDocumentForChat(documentId, {
      maxChars,
      maxNodeText: maxBlockText,
    })
    if (structuredContext) return structuredContext
  }

  const html = await getRenderedHtml(documentId)
  if (!html) return `TITLE: ${title}\n\n(empty document)`

  // If the content doesn't look like HTML (e.g. plain text from a PDF),
  // return it directly with the title header. This preserves paragraph
  // structure that htmlToMarkdown / DOMParser would collapse.
  if (!html.includes('<') || !html.includes('>')) {
    const text = html.slice(0, maxChars)
    const truncSuffix = html.length > maxChars
      ? '\n\n…[document truncated]'
      : ''
    return `TITLE: ${title}\n\n${text}${truncSuffix}`
  }

  let doc: Document
  try {
    doc = new DOMParser().parseFromString(html, 'text/html')
  } catch {
    return `TITLE: ${title}\n\n(could not parse document)`
  }

  const blocks = Array.from(
    doc.querySelectorAll<HTMLElement>(
      '[data-editable-region], [data-node-id]',
    ),
  )
  if (!blocks.length) {
    // Doc rendered but no editable regions — fall back to the
    // markdown form so the model at least sees prose.
    return `TITLE: ${title}\n\n${htmlToMarkdown(html, title).slice(0, maxChars)}`
  }

  const lines: string[] = [`TITLE: ${title}`, '']
  let used = lines.join('\n').length
  let truncated = false

  for (const el of blocks) {
    const regionKey = el.getAttribute('data-editable-region')
    const nodeId = el.getAttribute('data-node-id')
    const key = regionKey || nodeId || ''
    if (!key) continue
    const tag = el.tagName.toLowerCase()
    const text = collapseWhitespace(el.textContent || '')
    const trimmed =
      text.length > maxBlockText
        ? text.slice(0, maxBlockText) + '…'
        : text
    const line = regionKey
      ? `[${tag} region:${key}] ${trimmed}`
      : `[${tag} node:${key}] ${trimmed}`
    if (used + line.length + 1 > maxChars) {
      truncated = true
      break
    }
    lines.push(line)
    used += line.length + 1
  }

  if (truncated) {
    lines.push('')
    lines.push(
      '…[document truncated; ask Docsmith to focus on a specific section if you need full coverage]',
    )
  }

  return lines.join('\n')
}

function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Build the document's markdown representation for an LLM call.
 *
 * IMPORTANT: client-only. `htmlToMarkdown` uses `DOMParser` which is
 * a browser-only API — it will throw in a server action / API route.
 * Callers (CommentPanel, ChatPanel) compute the markdown here and
 * pass it INTO the server boundary as a string.
 *
 * We truncate to ~120k characters as a soft cap. GPT-5.5 has a
 * 200k+ token context window which is more than enough for typical
 * docs, but we don't want to send a 5MB blob from a doc that
 * accidentally embeds large data-URL images. Truncation keeps the
 * model focused on the prose-sized chunk.
 */
import { getRenderedHtml } from '@/lib/actions/documents'
import { htmlToMarkdown } from '@/lib/export/markdown'

const MAX_MARKDOWN_CHARS = 120_000

export async function getDocumentMarkdown(
  documentId: string,
  title: string,
): Promise<string> {
  const html = await getRenderedHtml(documentId)
  if (!html) return ''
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

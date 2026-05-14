'use server'

import { getRenderedHtml } from '@/lib/actions/documents'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'

/**
 * Returns clipboard-ready HTML for "Copy for Google Docs". The user
 * pastes this into Google Docs which has a high-fidelity HTML paste
 * importer — far better than what html-to-docx + .docx import can
 * achieve.
 *
 * The rendered HTML from getRenderedHtml is already wrapped with
 * BLANK_DOC_STYLESHEET for blank docs (via wrapBlankDocStylesIfNeeded),
 * so paragraph/heading/blockquote/list/callout/code styling works out
 * of the box. For imported HTML docs that use the Tailwind Play CDN,
 * we run precompileTailwindForHtml so utility classes resolve to real
 * CSS rules — Google Docs paste honors inline `<style>` blocks but
 * has no JS runtime, so a CDN <script src="cdn.tailwindcss.com"> in
 * the pasted HTML does nothing.
 *
 * Strips editor-only chrome that would render as garbage in Google
 * Docs:
 *   • `data-editable-region` attributes (internal IDs)
 *   • `<mark class="comment-highlight">` wrappers (UI-only)
 *   • `<script>` tags (won't run on paste; pure noise)
 *   • Tailwind CDN script (replaced by the precompile output above)
 */
export async function buildHtmlForGoogleDocsPaste(
  documentId: string,
): Promise<{ html: string; plain: string } | null> {
  let html = await getRenderedHtml(documentId)
  if (!html) return null

  // Run the Tailwind precompile if the doc references the CDN. This
  // resolves utility classes to actual CSS rules in a <style> block,
  // which Google Docs' paste importer understands. No-op for blank
  // docs and for docs that don't use the CDN.
  if (/<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["']/i.test(html)) {
    try {
      html = await precompileTailwindForHtml(html)
    } catch (e) {
      console.warn('[copy-for-gdocs] tailwind precompile failed; pasting unprocessed:', e)
    }
  }

  html = sanitizeForPaste(html)

  // Plain-text fallback for clipboard apps that don't read text/html.
  // Strip all tags + collapse whitespace. Good-enough for the
  // fallback case; Google Docs always uses text/html when both are
  // present.
  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { html, plain }
}

function sanitizeForPaste(html: string): string {
  return (
    html
      // Strip ALL <script> tags. None of them should run on paste —
      // and a leftover Tailwind CDN script would just sit dead.
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      // Strip the editor's data-editable-region attribute. Internal
      // IDs that look weird if Google Docs preserves them.
      .replace(/\s+data-editable-region\s*=\s*("[^"]*"|'[^']*')/gi, '')
      // Strip the editor's data-blank-doc attribute. Cosmetic.
      .replace(/\s+data-blank-doc\s*=\s*("[^"]*"|'[^']*')/gi, '')
      // Unwrap <mark class="comment-highlight"> wrappers — they're a
      // UI affordance, not part of the document content. Keeping them
      // would render as yellow highlights in Google Docs (some users
      // would want this, but most don't; opting for the cleaner
      // default).
      .replace(
        /<mark\b[^>]*\bclass\s*=\s*("|')[^"']*comment-highlight[^"']*\1[^>]*>([\s\S]*?)<\/mark>/gi,
        '$2',
      )
      // Strip any leftover {{region-xxx}} literals — these only appear
      // if a placeholder didn't get substituted (orphan). Render as
      // empty in the export rather than as garbage text.
      .replace(/\{\{region-[a-z0-9]+\}\}/gi, '')
  )
}

/**
 * Print-edition transform.
 *
 * The on-screen document and the PDF want different things. Instead of pouring
 * the screen HTML through a printer (continuous flow, full-bleed hero, motion,
 * screen tints), this re-authors the document into a *print edition*: a second
 * HTML rendition designed for the page — cover block, print type scale,
 * ink-on-paper contrast, deliberate pagination, figures/tables fitted to the
 * page box, screen-only behavior stripped.
 *
 * It reuses the Beautify model plumbing (prompt builder, multi-provider model
 * call, HTML finalization + image preservation) so it stays in lockstep with
 * the design system, and layers a print-specific instruction set on top.
 *
 * The output is still a self-contained HTML document; the PDF route renders it
 * with the same headless Chromium path and injects the print stylesheet as a
 * safety net.
 */

import {
  buildBeautifyPrompt,
  callBeautifyModel,
  finalizeBeautifyHtml,
} from '@/lib/beautify-core'
import {
  DEFAULT_BEAUTIFY_PROVIDER,
  isBeautifyProviderId,
  type BeautifyProviderId,
} from '@/lib/beautify-providers'

/** Extra, print-specific authoring instructions layered on the design system. */
const PRINT_EDITION_INSTRUCTIONS = [
  'PRINT EDITION MODE. Re-author this document as a print edition designed to be exported to a paged PDF — not a screen page run through a printer. Preserve every fact, number, link, table, image, and section from the source exactly; invent nothing. This is a re-typesetting pass, not a rewrite.',
  '',
  'Author for the page, not the scroll:',
  '- Open with a cover/title block sized to about one page (title, subtitle/byline, date if present). Do NOT use a full-bleed scrolling hero; a printed first page should not be wasted on a giant banner.',
  '- Use a print type scale: body around 11–12pt equivalent with tight, even leading (line-height ~1.4–1.5), and a clear heading hierarchy. Tune color for ink on paper — deep near-black ink on white, one restrained accent. Avoid screen-only glows, neon, low-contrast gray-on-gray, and large flat color fills that waste toner.',
  '- Paginate deliberately. Begin each major section or chapter on a fresh page using class="page-break-before" on the section wrapper where it aids reading. Add a compact table of contents after the cover only if the document is long and clearly sectioned.',
  '- Keep atomic blocks whole: wrap figures, tables, code blocks, and callouts so they do not split awkwardly across pages — add class="page-break-avoid" (or data-keep-together) to any block that must stay intact.',
  '- Fit everything to the page box: max-width:100% on media and tables, repeating table headers via thead, no element wider than the printable area, no horizontal scroll regions.',
  '- Strip screen-only behavior: no entrance animations, no hover-dependent content, no sticky/fixed navigation, no scroll-spy, no slide-deck navigation. Anything that only makes sense while scrolling should become static, printed content. Mark any genuinely screen-only element with class="no-print".',
  '',
  'Page-break hooks honored by the exporter (use them, sparingly and deliberately): class="page-break-before" (start a new page before this element), class="page-break-after" (break after), class="page-break-avoid" / data-keep-together (keep whole on one page), class="no-print" (omit from the PDF).',
  '',
  'The result must read as an intentionally typeset printed document: clean cover, disciplined pagination, nothing stranded, nothing clipped. Return only the complete standalone HTML document.',
].join('\n')

export type PrintEditionResult = {
  html: string
  provider: BeautifyProviderId
}

/**
 * Re-author a rendered document's HTML into a print edition.
 *
 * @param sourceHtml  the document's rendered HTML (from getRenderedHtml)
 * @param title       the document title
 * @param opts.provider  which inference provider to use (default: OpenAI)
 */
export async function transformToPrintEdition(
  sourceHtml: string,
  title: string,
  opts: { provider?: BeautifyProviderId } = {},
): Promise<PrintEditionResult> {
  const provider =
    opts.provider && isBeautifyProviderId(opts.provider)
      ? opts.provider
      : DEFAULT_BEAUTIFY_PROVIDER

  // Reuse the Beautify prompt builder so the print edition inherits the full
  // design system and image-preservation handling; layer the print-specific
  // instructions on top via the `instructions` channel.
  const { systemPrompt, userContent, imageMap } = buildBeautifyPrompt(
    sourceHtml,
    title || 'Document',
    'Existing document',
    { template: 'auto', instructions: PRINT_EDITION_INSTRUCTIONS },
  )

  const raw = await callBeautifyModel(
    provider,
    systemPrompt,
    userContent,
    'Existing document',
  )

  const html = finalizeBeautifyHtml(raw, imageMap)
  return { html, provider }
}

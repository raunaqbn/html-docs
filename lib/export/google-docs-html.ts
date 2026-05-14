'use server'

import { getRenderedHtml } from '@/lib/actions/documents'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'

const OPENAI_TIMEOUT_MS = 120_000

/**
 * "Copy for Google Docs" — runs the rendered doc through an LLM that
 * REWRITES it as a clean Google-Docs-friendly document while
 * preserving every word and the source's design principles.
 *
 * Why LLM (not static preprocessing): static rules can convert
 * known patterns (display:grid → table) but can't recognize that
 * "this is a 3-column comparison of thread states" should become a
 * <table> with thread names as headers and states as cells. The LLM
 * gets to interpret intent.
 *
 * Why not the dumb HTML clipboard path: even the browser's native
 * Cmd+A / Cmd+C produces clunky output — color highlights survive
 * as weird bg shadings, structure collapses, cards stack as plain
 * text without their card identity. We want a doc that LOOKS like a
 * human re-authored it for Google Docs, not a translation.
 *
 * Returns null on failure; caller surfaces a toast.
 */
export async function buildHtmlForGoogleDocsPaste(
  documentId: string,
): Promise<{ html: string; plain: string } | null> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    console.error('[copy-for-gdocs] OPENAI_API_KEY not set')
    return null
  }

  let sourceHtml = await getRenderedHtml(documentId)
  if (!sourceHtml) return null

  // Precompile Tailwind so the LLM sees real CSS rules instead of
  // utility class names floating in a vacuum. Imported docs that use
  // the CDN get most of their visual identity from these classes;
  // without resolving them the LLM has to guess what colors / spacing
  // / type scale the source intended.
  if (/<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["']/i.test(sourceHtml)) {
    try {
      sourceHtml = await precompileTailwindForHtml(sourceHtml)
    } catch (e) {
      console.warn('[copy-for-gdocs] tailwind precompile failed; continuing:', e)
    }
  }

  // Pre-sanitize: strip our editor's internal markers + dead scripts
  // so the LLM doesn't waste tokens on noise (and doesn't accidentally
  // preserve attributes like `data-editable-region` that mean nothing
  // outside the editor).
  const cleanedSource = preSanitize(sourceHtml)

  const llmHtml = await callOpenAIForGoogleDocsRewrite(cleanedSource, apiKey)
  if (!llmHtml) return null

  // Post-sanitize: belt-and-suspenders against the LLM accidentally
  // outputting anything we asked it not to (scripts, our internal
  // attrs, orphan placeholders).
  const finalHtml = postSanitize(llmHtml)

  // text/plain fallback for clipboard apps that don't accept
  // text/html. Strip tags + collapse whitespace.
  const plain = finalHtml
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

  return { html: finalHtml, plain }
}

function preSanitize(html: string): string {
  return (
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/\s+data-editable-region\s*=\s*("[^"]*"|'[^']*')/gi, '')
      .replace(/\s+data-blank-doc\s*=\s*("[^"]*"|'[^']*')/gi, '')
      .replace(
        /<mark\b[^>]*\bclass\s*=\s*("|')[^"']*comment-highlight[^"']*\1[^>]*>([\s\S]*?)<\/mark>/gi,
        '$2',
      )
      .replace(/\{\{region-[a-z0-9]+\}\}/gi, '')
  )
}

function postSanitize(html: string): string {
  // The LLM was instructed to output bare HTML, but it sometimes
  // wraps in markdown fences or adds a preamble. Strip those.
  let stripped = html.trim()
  if (stripped.startsWith('```')) {
    stripped = stripped.replace(/^```(?:html)?\s*\n?/i, '').replace(/\n?```\s*$/i, '')
  }
  // Defense in depth — same strips as preSanitize in case the LLM
  // copied them through.
  return preSanitize(stripped)
}

async function callOpenAIForGoogleDocsRewrite(
  sourceHtml: string,
  apiKey: string,
): Promise<string | null> {
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'

  const systemPrompt = [
    'You are an expert document re-author. Your job: take an HTML document and produce a NEW, clean HTML document that, when pasted into Google Docs, renders as a high-fidelity editable doc that preserves the source\'s information AND visual design principles.',
    '',
    'Hard rules — preserve content exactly:',
    '- Preserve every word, number, code snippet, link target, image src, and list item from the source. Do NOT paraphrase, summarize, shorten, expand, "improve", reorganize, or add commentary.',
    '- Do NOT invent facts, sections, statistics, citations, headings, or content that isn\'t in the source. If the source is sparse, your output is sparse.',
    '- Preserve all images (<img src=...>). Keep the exact src attribute (data URLs and HTTP URLs both).',
    '- Preserve all links (<a href=...>). Keep href targets unchanged.',
    '',
    'Design principles — derive from the source, apply to the output:',
    '- Read the source\'s typography (serif vs sans, sizes, weights, letter-spacing), color palette (background, accent, text, border tints), spacing rhythm, and section labeling style (e.g. small-caps "01 / Problem" eyebrows). Carry these forward as inline styles.',
    '- Match the source\'s visual hierarchy: if the source uses 5 type sizes, your output uses 5. If it uses small-caps section labels with two-digit prefixes, keep those. If it uses hairline borders over filled cards, prefer that.',
    '- Preserve the source\'s color identity: backgrounds, accent color, callout tints. Apply them as inline `style="background:...;color:..."` attributes — Google Docs reads inline styles cleanly.',
    '',
    'Google Docs adaptation — translate web layouts to flow-document equivalents:',
    '- CSS grid / flex card layouts → real `<table>` elements. Each card row becomes a `<tr>`, each card a `<td>`. If the cards have headers/labels (e.g. "Thread 1", "Thread 2", "Thread 3"), use a `<thead>` row. Apply inline border/padding/bg styles on cells to preserve the card visual identity.',
    '- Callout boxes (aside, div with bg + border) → `<blockquote>` with a thick left-border, padded background, and the source\'s leading icon/emoji as a bold prefix.',
    '- Code-block header bars (e.g. "THREADING EXAMPLE / threading.Thread" above a `<pre>`) → bold `<p>` with the title before the `<pre>`. Don\'t lose the title.',
    '- Eyebrow tags / small-caps section labels ("01 / PROBLEM") → `<p>` with `style="text-transform:uppercase;letter-spacing:0.1em;font-size:0.75em;color:..."`. Keep the prefix number and divider.',
    '- Absolutely-positioned decorative elements (background blobs, sticky chrome) → strip. They don\'t paste meaningfully.',
    '- Hover states / sr-only duplicate content → dedupe. If the source has the same text twice (once visible, once for accessibility), output it once.',
    '- Sidebars and navigation: if they aren\'t doc content (e.g. a top navbar), strip. If they ARE doc content (e.g. a table of contents the user clearly authored), keep as a flat list of links at the top.',
    '',
    'Output requirements:',
    '- Output ONLY the cleaned HTML. No markdown fences. No preamble. No commentary. No "Here is the rewritten document:".',
    '- Inline ALL styles via `style="..."` attributes on each element. Do NOT use `<style>` blocks, `<link>` tags, or class attributes — Google Docs paste handles inline styles best.',
    '- Use semantic HTML5: `<h1>`-`<h6>`, `<p>`, `<ul>`/`<ol>`/`<li>`, `<blockquote>`, `<pre>`/`<code>`, `<table>`/`<thead>`/`<tbody>`/`<tr>`/`<th>`/`<td>`, `<img>`, `<a>`, `<strong>`/`<em>`/`<u>`/`<s>`.',
    '- No scripts, no iframes, no forms, no buttons, no data-* attributes, no class attributes, no id attributes (except as needed for `<a name="...">` link anchors), no comments.',
    '- Wrap the document in `<article>...</article>` or just emit a series of body-level elements. No `<html>`/`<head>`/`<body>` wrappers needed — the user is pasting into Google Docs which strips those anyway.',
    '',
    'Edge cases:',
    '- If a `<table>` is already present in the source AND it\'s genuinely tabular data (not used for layout), preserve as-is with inline styles.',
    '- If the source has todos (checkboxes), keep them but render the checkbox state as a unicode glyph (☐ unchecked, ☑ checked) followed by the label text inside `<p>`. Google Docs paste handles this better than `<input type="checkbox">`.',
    '- If an image has no useful alt text, leave alt empty rather than inventing a description.',
  ].join('\n')

  const userPrompt = `Re-author this HTML document for Google Docs paste. Source:\n\n${sourceHtml}`

  let response: Response
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
  } catch (e) {
    console.error('[copy-for-gdocs] OpenAI request failed:', e)
    return null
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    console.error('[copy-for-gdocs] OpenAI non-2xx:', response.status, errBody.slice(0, 500))
    return null
  }

  let json: unknown
  try {
    json = await response.json()
  } catch (e) {
    console.error('[copy-for-gdocs] OpenAI body parse failed:', e)
    return null
  }

  const content =
    (json as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message
      ?.content
  if (!content || typeof content !== 'string') {
    console.error('[copy-for-gdocs] OpenAI returned no content:', json)
    return null
  }
  return content
}

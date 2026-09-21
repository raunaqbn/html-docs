'use server'

import { getRenderedHtml } from '@/lib/actions/documents'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import {
  OPENROUTER_CHAT_URL,
  isOpenRouterConfigured,
  openrouterHeaders,
  toOpenRouterModel,
} from '@/lib/ai/openrouter'

const OPENAI_TIMEOUT_MS = 240_000 // 4 minutes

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
): Promise<{ html: string; plain: string } | { error: string } | null> {
  if (!isOpenRouterConfigured()) {
    console.error('[copy-for-gdocs] OPENROUTER_API_KEY not set')
    return { error: 'OPENROUTER_API_KEY is not configured on the server.' }
  }

  let sourceHtml: string
  try {
    sourceHtml = await getRenderedHtml(documentId)
  } catch (e) {
    console.error('[copy-for-gdocs] getRenderedHtml threw:', e)
    return { error: 'Failed to read document content.' }
  }
  if (!sourceHtml) {
    console.error('[copy-for-gdocs] getRenderedHtml returned empty for doc:', documentId)
    return { error: 'Document has no renderable content (empty or unsupported type).' }
  }

  // Precompile Tailwind for small documents so the LLM sees real CSS
  // values instead of raw utility classes. Skip for large docs — the
  // compiled output would blow up the token count. preSanitize() will
  // strip any resulting style block over 4KB, so this only helps when
  // the compiled output is reasonably sized.
  if (
    sourceHtml.length < 60_000 &&
    /<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["']/i.test(sourceHtml)
  ) {
    try {
      sourceHtml = await precompileTailwindForHtml(sourceHtml)
    } catch (e) {
      console.warn('[copy-for-gdocs] tailwind precompile failed; continuing:', e)
    }
  }

  // Pre-sanitize: strip large style blocks, scripts, editor markers,
  // and excess whitespace to minimize token count.
  let cleanedSource = preSanitize(sourceHtml)

  // Inline remote images as base64 data URIs so they survive the
  // clipboard round-trip into Google Docs. Google Docs won't fetch
  // from Supabase storage or other authenticated/private URLs.
  try {
    cleanedSource = await inlineRemoteImages(cleanedSource)
  } catch (e) {
    console.warn('[copy-for-gdocs] image inlining failed; continuing:', e)
  }

  // Guard against documents too large for the LLM context window.
  // ~200KB of HTML ≈ 50-60K tokens. Beyond this the call will
  // timeout or produce truncated output. Bump limit slightly to
  // accommodate inlined base64 images.
  const MAX_SOURCE_BYTES = 400_000
  if (cleanedSource.length > MAX_SOURCE_BYTES) {
    console.warn(`[copy-for-gdocs] Source HTML too large: ${cleanedSource.length} bytes (max ${MAX_SOURCE_BYTES})`)
    return { error: `Document is too large for Google Docs conversion (${Math.round(cleanedSource.length / 1024)}KB). Try a shorter document.` }
  }

  const llmHtml = await callOpenAIForGoogleDocsRewrite(cleanedSource)
  if (!llmHtml) return { error: 'LLM rewrite failed — check server logs for details.' }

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

/**
 * Find all <img src="https://..."> tags and replace the src with an
 * inline base64 data URI. This ensures images survive the clipboard
 * round-trip into Google Docs (which won't fetch remote URLs).
 *
 * Skips images that are already data URIs or SVG markup.
 * Fetches in parallel with a 5-second timeout per image.
 * On failure for any individual image, leaves the original src intact.
 */
async function inlineRemoteImages(html: string): Promise<string> {
  const imgRegex = /<img\b([^>]*?)src\s*=\s*(["'])(https?:\/\/[^"']+)\2([^>]*?)>/gi
  const matches: Array<{ full: string; url: string }> = []

  let match: RegExpExecArray | null
  while ((match = imgRegex.exec(html)) !== null) {
    matches.push({ full: match[0], url: match[3] })
  }

  if (matches.length === 0) return html

  // Fetch all images in parallel, with individual timeouts
  const results = await Promise.allSettled(
    matches.map(async ({ url }) => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5_000)
      try {
        const res = await fetch(url, { signal: controller.signal })
        if (!res.ok) return null
        const contentType = res.headers.get('content-type') || 'image/png'
        const buffer = await res.arrayBuffer()
        // Skip images larger than 2MB to avoid bloating the HTML
        if (buffer.byteLength > 2 * 1024 * 1024) return null
        const base64 = Buffer.from(buffer).toString('base64')
        return `data:${contentType};base64,${base64}`
      } catch {
        return null
      } finally {
        clearTimeout(timeout)
      }
    }),
  )

  let result = html
  for (let i = 0; i < matches.length; i++) {
    const r = results[i]
    if (r.status === 'fulfilled' && r.value) {
      // Replace just the URL inside the src attribute
      result = result.replace(matches[i].full, matches[i].full.replace(matches[i].url, r.value))
    }
  }

  return result
}

function preSanitize(html: string): string {
  let cleaned = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<link\b[^>]*\brel\s*=\s*("|')stylesheet\1[^>]*>/gi, '')
    .replace(/\s+data-editable-region\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\s+data-blank-doc\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/\s+data-canvas\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(
      /<mark\b[^>]*\bclass\s*=\s*("|')[^"']*comment-highlight[^"']*\1[^>]*>([\s\S]*?)<\/mark>/gi,
      '$2',
    )
    .replace(/\{\{region-[a-z0-9]+\}\}/gi, '')

  // Strip large <style> blocks (>4KB) — these are typically generated
  // Tailwind/framework dumps that blow up token count. Small intentional
  // style blocks survive so the LLM can read custom CSS for design cues.
  cleaned = cleaned.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (match, inner) => {
    return inner.length > 4096 ? '' : match
  })

  // Collapse whitespace runs (indentation, blank lines) to save tokens
  cleaned = cleaned
    .replace(/\n\s*\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')

  return cleaned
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
  stripped = preSanitize(stripped)
  // Strip stray page-background colors from text elements. The LLM
  // is told not to set bg on h1-h6/p/ul/ol/li/span/a but sometimes
  // it does anyway (especially on a heading mirroring the source's
  // page bg). Without this, Google Docs paste shows ugly highlight
  // rectangles behind the text. Cards / blockquotes / code blocks /
  // table cells keep their bg.
  stripped = stripPageBackgrounds(stripped)
  return stripped
}

const TEXT_BG_TAGS = new Set([
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'p', 'ul', 'ol', 'li',
  'span', 'a', 'strong', 'em', 'u', 's',
  'article', 'section', 'header', 'footer', 'nav', 'main',
])

/**
 * Walk the HTML string and strip `background` / `background-color`
 * declarations from any element whose tag is in TEXT_BG_TAGS. Cards
 * and other tags (blockquote, pre, td, th, div, aside) keep their
 * bg — those are the elements where bg is intentional.
 *
 * Cheap regex-based pass over `style="..."` attributes. Doesn't
 * use a real parser because the LLM output is always our own
 * shape (no nested style attributes, no comments inside style).
 */
function stripPageBackgrounds(html: string): string {
  return html.replace(
    /<([a-z][a-z0-9]*)\b([^>]*?)\sstyle\s*=\s*("|')([^"']*)\3([^>]*)>/gi,
    (match, tag, before, _quote, styleVal, after) => {
      const lowerTag = tag.toLowerCase()
      if (!TEXT_BG_TAGS.has(lowerTag)) return match
      const cleaned = styleVal
        // Remove background-color: ...; (with optional trailing ;)
        .replace(/(?:^|;)\s*background-color\s*:[^;]*;?/gi, '')
        // Remove background: ...; (the shorthand)
        .replace(/(?:^|;)\s*background\s*:[^;]*;?/gi, '')
        .trim()
        .replace(/^;|;$/g, '')
        .trim()
      if (!cleaned) {
        // Whole style attribute was just bg — drop it entirely.
        return `<${tag}${before}${after}>`
      }
      return `<${tag}${before} style="${cleaned}"${after}>`
    },
  )
}

async function callOpenAIForGoogleDocsRewrite(
  sourceHtml: string,
): Promise<string | null> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )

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
    '- Read the source\'s typography (serif vs sans, sizes, weights, letter-spacing), accent color, text color, border tints, and section labeling style (e.g. small-caps "01 / Problem" eyebrows). Carry these forward as inline styles.',
    '- Match the source\'s visual hierarchy: if the source uses 5 type sizes, your output uses 5. If it uses small-caps section labels with two-digit prefixes, keep those. If it uses hairline borders over filled cards, prefer that.',
    '- Preserve the source\'s ACCENT color (links, eyebrow tags, distinctive headings) via `color:` on inline elements.',
    '',
    'BACKGROUND COLOR RULE — critical:',
    '- The destination (Google Docs) supplies its own page background. Do NOT apply the source\'s page-level background color (typically a near-white cream like #faf9f5 / #fafaf8 / #f6f1e8) to ANY element in your output. If you set background on a paragraph, heading, list item, or list, it shows up in Google Docs as an ugly highlighted rectangle behind the text.',
    '- ONLY set `background:` / `background-color:` on elements that are intentionally visually distinct from the surrounding flow text:',
    '  * `<blockquote>` for callout boxes (light tinted bg + thick left border).',
    '  * `<pre>` for code blocks (light grey or cream bg).',
    '  * `<td>`/`<th>` inside `<table>` for header rows or alternating rows (light tint only).',
    '  * Standalone "card" `<div>`s only when the source has a clearly bordered, padded card with a distinct bg color from the page.',
    '- For everything else (`<h1>`-`<h6>`, `<p>`, `<ul>`/`<ol>`/`<li>`, `<span>`, `<a>`), DO NOT set any background. Leave them transparent so Google Docs\' page bg shows through.',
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
    'SPACING AND LINE-HEIGHT — critical for a clean paste:',
    '- Use TIGHT spacing throughout. Google Docs already adds its own padding, so your inline styles must be compact or the result looks double-spaced.',
    '- Line-height: set `line-height:1.15` on body-level text (`<p>`, `<li>`, `<td>`, `<th>`, `<blockquote>`). Do NOT use 1.4, 1.5, 1.6, or any generous line-height. The goal is "Single" or near-single spacing in Google Docs.',
    '- Paragraph margins: use `margin:0 0 0.4em 0` on `<p>` tags. Do NOT use 1em, 1.5em, or larger bottom margins. Consecutive paragraphs should feel tight, not double-spaced.',
    '- Heading margins: `margin:0.8em 0 0.2em 0` for `<h1>`-`<h6>`. Headings get a bit of space above but minimal below.',
    '- List margins: `margin:0 0 0.4em 0` on `<ul>`/`<ol>`, and `margin:0` on `<li>` (rely on list\'s own spacing). No extra vertical gaps between list items.',
    '- Table cell padding: `padding:4px 8px` on `<td>`/`<th>`. Do NOT use 12px, 16px, or larger padding. Table cells should be compact.',
    '- Do NOT add empty `<p>` tags, `<br>` tags, or spacer elements between sections, inside table cells, or anywhere else for visual spacing. Let margins handle spacing.',
    '- Inside table cells: put content DIRECTLY in the `<td>`/`<th>`. If the cell has a single line of text, do NOT wrap it in a `<p>`. Only use `<p>` tags inside cells when the cell genuinely has multiple distinct paragraphs. For bullet lists inside cells, use `<ul>`/`<li>` directly with `margin:0; padding-left:1.2em` on the `<ul>`.',
    '- Do NOT add a trailing `<p>` or `<br>` after the last content element inside a `<td>`. This creates ugly blank space at the bottom of cells.',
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
    '',
    'Complex visual elements (architecture diagrams, flowcharts, positioned layouts):',
    '- Some sections of the source use CSS positioning, flexbox/grid with many nested boxes, arrows (SVG or CSS borders/transforms), or other complex visual constructs to render diagrams, architecture diagrams, flowcharts, state machines, or similar visuals.',
    '- These CANNOT be faithfully represented in Google Docs as tables or lists — do NOT attempt to decompose them into simplified structures.',
    '- If the complex visual section contains an `<img>` tag (including a data URI), preserve the `<img>` tag exactly as-is. This is the screenshot of the diagram and is the correct representation.',
    '- If the complex visual section is pure HTML/CSS (no `<img>`), wrap the entire section in a `<blockquote>` with a light border and background, starting with a bold italic label like "[Diagram: Storage Architecture]" (using the section heading or a descriptive name), followed by a plain-text description of what the diagram shows — the key components and their relationships. Keep the description concise (3-5 sentences max).',
    '- Preserve any caption or heading associated with the diagram.',
  ].join('\n')

  const userPrompt = `Re-author this HTML document for Google Docs paste. Source:\n\n${sourceHtml}`

  let response: Response
  try {
    response = await fetch(OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: openrouterHeaders(),
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        max_completion_tokens: 16384,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[copy-for-gdocs] OpenAI request failed:', e)
    return null
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    console.error('[copy-for-gdocs] OpenAI non-2xx:', response.status, errBody.slice(0, 500))
    return null
  }

  // Read streamed SSE chunks and accumulate the content.
  // Streaming keeps the Vercel function alive (active I/O) so we
  // don't hit the serverless idle timeout that killed the blocking call.
  try {
    const reader = response.body?.getReader()
    if (!reader) {
      console.error('[copy-for-gdocs] No response body reader')
      return null
    }
    const decoder = new TextDecoder()
    let content = ''
    let buffer = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data: ')) continue
        const data = trimmed.slice(6)
        if (data === '[DONE]') continue
        try {
          const parsed = JSON.parse(data)
          const delta = parsed.choices?.[0]?.delta?.content
          if (delta) content += delta
        } catch {
          // skip malformed chunks
        }
      }
    }

    if (!content) {
      console.error('[copy-for-gdocs] OpenAI stream returned no content')
      return null
    }
    return content
  } catch (e) {
    console.error('[copy-for-gdocs] Stream read failed:', e)
    return null
  }
}

/**
 * Beautify core — the model-facing layer shared by the Beautify server actions
 * (`lib/actions/documents.ts`, a `'use server'` file) and the streaming preview
 * route (`app/api/beautify/preview/route.ts`).
 *
 * This is a PLAIN module (not `'use server'`) so a route handler can import it.
 * It holds the prompt builder, the per-provider model calls (both streaming and
 * accumulate-to-string), HTML finalization (validate + image restore), and a few
 * pure helpers (slide-nav injection, access check, blank-doc styles) the route
 * needs. No per-user auth happens here — callers gate access first.
 */

import * as cheerio from 'cheerio'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  OPENROUTER_CHAT_URL,
  openrouterHeaders,
  toOpenRouterModel,
} from '@/lib/ai/openrouter'
import { isAdmin } from '@/lib/auth/admin'
import { BLANK_DOC_STYLESHEET } from '@/components/blocks/blank-doc-styles'
import {
  extractAndReplaceImages,
  restoreImages,
  ensureAllImagesPresent,
} from '@/lib/image-preservation'
import { DESIGN_SYSTEM } from '@/lib/design-system'
import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import type { BeautifyProviderId } from '@/lib/beautify-providers'

export const OPENAI_TIMEOUT_MS = 300_000
// ~75k tokens of source. Keep in sync with the copy in lib/actions/documents.ts.
export const BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS = 300_000

export type RedesignSourceLabel =
  | 'Google Doc'
  | 'Google Slides'
  | 'Pasted document'
  | 'Existing document'
  | 'PDF document'

type ImageMap = ReturnType<typeof extractAndReplaceImages>['imageMap']

// ──────────────────────────────────────────────────────────────────────────
// Prompt building
// ──────────────────────────────────────────────────────────────────────────

export function buildBeautifyPrompt(
  sourceHtml: string,
  title: string,
  sourceLabel: RedesignSourceLabel,
  options: { template?: BeautifyTemplateId; instructions?: string } = {},
): { systemPrompt: string; userContent: string; imageMap: ImageMap } {
  // Extract images, replace src with short placeholders so the LLM doesn't
  // drop or mangle long URLs / data URIs.
  const { processedHtml, imageMap, preservationPrompt } =
    extractAndReplaceImages(sourceHtml)

  const selectedTemplate = getBeautifyTemplate(options.template ?? 'auto')
  const templateMode =
    selectedTemplate.id === 'auto'
      ? [
          'Template mode: Auto.',
          'Infer the document purpose and apply exactly one pattern from the list below.',
        ].join('\n')
      : [
          `Template mode: ${selectedTemplate.label}.`,
          `Apply this selected pattern unless it would clearly corrupt the source: ${selectedTemplate.prompt}`,
          'If the selected pattern is fundamentally incompatible with the source, use the closest polished readable-document structure and preserve all facts.',
        ].join('\n')
  const additionalInstructions = options.instructions?.trim()

  const systemPrompt = [
    'You convert exported Google Docs, Google Slides, and pasted document content into polished, editable, standalone HTML documents.',
    'You also transform existing editable HTML documents into newly polished, editable, standalone HTML documents.',
    'First infer the document type from the source content unless an explicit template mode is provided, then apply exactly one of the prescriptive HTML artifact patterns below. Do not freestyle a generic theme. The pattern determines both the structural sections and the visual register.',
    templateMode,
    additionalInstructions
      ? `User extra instructions, lower priority than factual preservation and safety: ${additionalInstructions}`
      : '',
    'Core principle: HTML should make the document spatial and scannable, not just prettier markdown. Use purpose-built structure — side-by-side comparisons, timelines, annotated sections, dashboards, diagrams, cards, tables, status chips, callouts, compact navigation — when they help the reader understand the work faster than a linear scroll. If you would default to a bulleted list, ask whether a small table or two-column layout would read better.',
    ...DESIGN_SYSTEM,
    ...BEAUTIFY_TEMPLATES.filter((template) => template.id !== 'auto').map((template) => template.prompt),
    'For Google Slides sources, preserve any provided slide screenshot images in the generated HTML. Treat them as source visuals, not decoration. You may crop with object-fit, use them as a side panel, figure, or quiet full-slide backdrop with readable overlays, but do not drop them unless an image URL is broken or duplicates the same slide visual. If the slide screenshot already contains most of the information, pair it with minimal extracted text rather than duplicating everything.',
    'For slide-deck outputs, emulate the quality bar of a hand-authored editorial HTML deck: CSS design tokens, full-screen sections, scroll snapping, large type, restrained palette, no card-heavy report layout, and no document-style table of contents. Since scripts are forbidden, do not add keyboard navigation JS; make the deck presentable via normal scrolling and browser presentation/full-screen mode.',
    'Use inline SVG diagrams only when they clarify existing content. CSS-only charts and progress bars are allowed when numbers or statuses exist in the source. Hand-author the SVG — no auto-generated chart aesthetics, no library look. Do not add fake metrics, fabricated trend lines, invented timelines, or visuals the source does not support.',
    'Render the document title exactly once. If the first source heading matches or substantially duplicates the document title, use it as the page title and do not repeat it as the first section heading. Start the body sections with the next meaningful heading.',
    'Preserve wording, meaning, links, images, tables, and factual claims from the source. Do not invent facts, numbers, people, dates, decisions, action items, or sections that are not in the document. If the source is sparse, the output is sparse — an honest one-pager beats a padded report.',
    'Return only complete valid HTML with <!doctype html>, <html>, <head>, an embedded <style>, and <body>. No markdown fences, no commentary, no scripts, no external CSS, no external JS, no tracking pixels, no remote font imports.',
    // Image preservation instructions — appended only when images exist
    preservationPrompt,
  ]
    .filter(Boolean)
    .join('\n')

  const userContent = [
    `Source type: ${sourceLabel}`,
    `Document title: ${title}`,
    '',
    `Cleaned ${sourceLabel} source:`,
    processedHtml,
  ].join('\n')

  return { systemPrompt, userContent, imageMap }
}

// ──────────────────────────────────────────────────────────────────────────
// Model calls — streaming generators + accumulate helper
// ──────────────────────────────────────────────────────────────────────────

function extractOpenAIErrorMessage(details: string): string {
  if (!details.trim()) return ''
  try {
    const parsed = JSON.parse(details) as {
      error?: { message?: unknown; code?: unknown; type?: unknown }
    }
    const message = typeof parsed.error?.message === 'string' ? parsed.error.message : ''
    const code = typeof parsed.error?.code === 'string' ? parsed.error.code : ''
    const type = typeof parsed.error?.type === 'string' ? parsed.error.type : ''
    return [message, code && `code: ${code}`, type && `type: ${type}`].filter(Boolean).join(' ')
  } catch {
    return details.slice(0, 500)
  }
}

/** Pull the assembled text out of an OpenInfer `response.completed` final object. */
function extractOpenInferText(response: unknown): string {
  const r = response as
    | { output_text?: string; output?: Array<{ content?: Array<{ text?: string }> }> }
    | undefined
  if (!r) return ''
  if (typeof r.output_text === 'string') return r.output_text
  let out = ''
  for (const item of Array.isArray(r.output) ? r.output : []) {
    for (const part of Array.isArray(item?.content) ? item.content : []) {
      if (typeof part?.text === 'string') out += part.text
    }
  }
  return out
}

/** Yield the `data:` payload of each SSE event block from a byte stream. */
async function* readDataLines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  const flush = function* (block: string): Generator<string> {
    const payload = block
      .split('\n')
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trim())
      .join('\n')
    if (payload) yield payload
  }
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let sep: number
    while ((sep = buffer.indexOf('\n\n')) !== -1) {
      yield* flush(buffer.slice(0, sep))
      buffer = buffer.slice(sep + 2)
    }
  }
  if (buffer.trim()) yield* flush(buffer)
}

async function* streamOpenAIBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): AsyncGenerator<string> {
  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  })
  if (!response.ok || !response.body) {
    const details = await response.text().catch(() => '')
    const err = extractOpenAIErrorMessage(details)
    console.error(`[v0] ${sourceLabel} OpenAI conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(err ? `OpenAI conversion failed (${response.status}): ${err}` : `OpenAI conversion failed (${response.status}).`)
  }
  for await (const payload of readDataLines(response.body)) {
    if (payload === '[DONE]') break
    try {
      const j = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> }
      const piece = j.choices?.[0]?.delta?.content
      if (typeof piece === 'string' && piece) yield piece
    } catch {
      // ignore keep-alive / non-JSON lines
    }
  }
}

async function* streamClaudeBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): AsyncGenerator<string> {
  // Claude reaches us through OpenRouter, which speaks Chat Completions only —
  // there is no Anthropic-native Messages endpoint to point the SDK at. Two
  // translations from the former native call:
  //   - `thinking: { type: 'adaptive' }` → `reasoning: { effort: 'high' }`.
  //     OpenRouter turns effort into a budget of min(max_tokens * 0.8, 128000),
  //     i.e. 51200 here, which stays under max_tokens as required.
  //   - `stop_reason: 'refusal'` has no Chat Completions equivalent, so a
  //     refusal now surfaces as an empty body and is reported by the caller.
  const model = toOpenRouterModel(
    process.env.OPENROUTER_CLAUDE_MODEL?.trim() || process.env.ANTHROPIC_MODEL?.trim() || 'claude-opus-4-8',
    'anthropic',
  )
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: 'POST',
    headers: openrouterHeaders(),
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model,
      stream: true,
      // High ceiling so a long document's beautified output isn't truncated
      // mid-doc. Safe because we stream the response.
      max_tokens: 64000,
      reasoning: { effort: 'high' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  })
  if (!response.ok || !response.body) {
    const details = await response.text().catch(() => '')
    const err = extractOpenAIErrorMessage(details)
    console.error(`[v0] ${sourceLabel} Claude conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(
      err
        ? `Claude conversion failed (${response.status}): ${err}`
        : `Claude conversion failed (${response.status}).`,
    )
  }
  for await (const payload of readDataLines(response.body)) {
    if (payload === '[DONE]') break
    try {
      const j = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> }
      const piece = j.choices?.[0]?.delta?.content
      if (typeof piece === 'string' && piece) yield piece
    } catch {
      // ignore keep-alive / non-JSON lines
    }
  }
}

async function* streamOpenInferBeautify(
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel,
): AsyncGenerator<string> {
  const apiKey = process.env.OPENINFER_API_KEY
  if (!apiKey) throw new Error('OPENINFER_API_KEY is not configured.')
  const response = await fetch('https://platform.openinfer.io/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    body: JSON.stringify({
      model: '@oi/beta',
      stream: true,
      instructions: systemPrompt,
      input: userContent,
    }),
  })
  if (!response.ok || !response.body) {
    const details = await response.text().catch(() => '')
    console.error(`[v0] ${sourceLabel} OpenInfer conversion failed:`, response.status, details.slice(0, 1000))
    throw new Error(`OpenInfer conversion failed (${response.status}).`)
  }
  let sawDelta = false
  let completedText = ''
  for await (const payload of readDataLines(response.body)) {
    if (payload === '[DONE]') continue
    try {
      const evt = JSON.parse(payload) as { type?: string; delta?: unknown; response?: unknown }
      if (evt.type === 'response.output_text.delta' && typeof evt.delta === 'string') {
        sawDelta = true
        if (evt.delta) yield evt.delta
      } else if (evt.type === 'response.completed') {
        completedText = extractOpenInferText(evt.response) || completedText
      }
    } catch {
      // ignore
    }
  }
  // Fallback: some responses only carry the final object, no incremental deltas.
  if (!sawDelta && completedText) yield completedText
}

/** Stream raw generated HTML chunks from the selected provider. */
export async function* streamBeautifyModel(
  provider: BeautifyProviderId,
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel = 'Existing document',
): AsyncGenerator<string> {
  switch (provider) {
    case 'claude':
      yield* streamClaudeBeautify(systemPrompt, userContent, sourceLabel)
      return
    case 'openinfer':
      yield* streamOpenInferBeautify(systemPrompt, userContent, sourceLabel)
      return
    case 'openai':
    default:
      yield* streamOpenAIBeautify(systemPrompt, userContent, sourceLabel)
      return
  }
}

/** Non-streaming convenience: accumulate the whole generation into a string. */
export async function callBeautifyModel(
  provider: BeautifyProviderId,
  systemPrompt: string,
  userContent: string,
  sourceLabel: RedesignSourceLabel = 'Existing document',
): Promise<string> {
  let out = ''
  for await (const chunk of streamBeautifyModel(provider, systemPrompt, userContent, sourceLabel)) {
    out += chunk
  }
  return out
}

// ──────────────────────────────────────────────────────────────────────────
// HTML finalization + pure helpers
// ──────────────────────────────────────────────────────────────────────────

function stripMarkdownCodeFence(content: string): string {
  const trimmed = content.trim()
  const match = trimmed.match(/^```(?:html)?\s*([\s\S]*?)\s*```$/i)
  return (match?.[1] ?? trimmed).trim()
}

export function validateGeneratedHtml(html: string): string {
  const cleaned = stripMarkdownCodeFence(html)
  const $ = cheerio.load(cleaned)
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim()

  if (!/<html[\s>]/i.test(cleaned) || !$('body').length || !$('style').length || bodyText.length < 20) {
    throw new Error('The AI response was not valid HTML. Please try again.')
  }

  // Strip unsupported tags instead of rejecting the entire response.
  $('script, link[rel="stylesheet"], iframe, object, embed').remove()

  return $.html()
}

/** Validate the raw generation and restore any image placeholders. */
export function finalizeBeautifyHtml(raw: string, imageMap: ImageMap): string {
  let result = validateGeneratedHtml(raw)
  if (imageMap.size > 0) {
    result = restoreImages(result, imageMap)
    result = ensureAllImagesPresent(result, imageMap)
  }
  return result
}

/** Remove `<mark class="comment-highlight">…</mark>` wrappers, keeping inner content. */
export function stripCommentHighlights(html: string): string {
  return html.replace(
    /<mark\b[^>]*\bclass\s*=\s*["'][^"']*\bcomment-highlight\b[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi,
    '$1',
  )
}

export function wrapBlankDocStylesIfNeeded(html: string): string {
  if (!/data-blank-doc/i.test(html)) return html
  const styleBlock =
    `<style data-html-docs-blank-doc-styles>` +
    BLANK_DOC_STYLESHEET +
    `\nbody{font-family:'Inter',ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1a1915;background:#faf9f5;margin:0;-webkit-font-smoothing:antialiased;}\n` +
    `</style>`
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${styleBlock}</head>`)
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Document</title>
${styleBlock}
</head>
<body>${html}</body>
</html>`
}

export async function canBeautifyDocument(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  ownerId: string | null,
  user: { id: string; email: string | null | undefined },
): Promise<boolean> {
  if (isAdmin(user) || ownerId === user.id) return true
  const { data: collaborator } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .eq('user_id', user.id)
    .in('role', ['editor', 'admin'])
    .maybeSingle()
  return Boolean(collaborator)
}

/** Append the trusted slide-navigation script to a slide-deck document. */
export function injectTrustedSlideNavigation(html: string): string {
  const script = String.raw`<script data-html-docs-slide-navigation="true">
(function () {
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  if (!slides.length) return;

  var counter = document.createElement('div');
  counter.setAttribute('aria-live', 'polite');
  counter.style.cssText = [
    'position:fixed',
    'right:24px',
    'bottom:18px',
    'z-index:2147483647',
    'font:12px/1.2 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
    'color:rgba(31,27,22,.58)',
    'background:rgba(250,249,245,.72)',
    'border:1px solid rgba(31,27,22,.12)',
    'border-radius:999px',
    'padding:6px 9px',
    'backdrop-filter:blur(8px)',
    'user-select:none',
    'pointer-events:none'
  ].join(';');
  document.body.appendChild(counter);

  var current = 0;
  function updateCounter() {
    counter.textContent = String(current + 1) + ' / ' + String(slides.length);
  }
  function go(index) {
    current = Math.max(0, Math.min(slides.length - 1, index));
    slides[current].scrollIntoView({ behavior: 'smooth', block: 'start' });
    updateCounter();
  }

  document.addEventListener('keydown', function (event) {
    if (event.defaultPrevented) return;
    var tag = event.target && event.target.tagName ? event.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (event.target && event.target.isContentEditable)) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'PageDown' || event.key === ' ') {
      event.preventDefault();
      go(current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp' || event.key === 'PageUp') {
      event.preventDefault();
      go(current - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      go(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      go(slides.length - 1);
    }
  });

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var index = slides.indexOf(entry.target);
        if (index >= 0) {
          current = index;
          updateCounter();
        }
      });
    }, { threshold: 0.6 });
    slides.forEach(function (slide) { observer.observe(slide); });
  }

  updateCounter();
})();
</script>`

  if (/<\/body\s*>/i.test(html)) {
    return html.replace(/<\/body\s*>/i, `${script}\n</body>`)
  }
  return `${html}\n${script}`
}

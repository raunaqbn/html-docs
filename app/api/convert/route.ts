/**
 * POST /api/convert
 *
 * Converts pasted content (plaintext, HTML, markdown) into a polished
 * HTML document in a single LLM pass that combines the chosen
 * transformation with the chosen output format.
 *
 * Streams the model response as SSE so the client can show
 * incremental progress and render the preview as chunks arrive.
 */

import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import {
  OPENROUTER_CHAT_URL,
  isOpenRouterConfigured,
  openrouterHeaders,
  toOpenRouterModel,
} from '@/lib/ai/openrouter'
import { DESIGN_SYSTEM } from '@/lib/design-system'

export const runtime = 'nodejs'
export const maxDuration = 120

type ConvertRequest = {
  content: string
  inputFormat: 'html' | 'markdown' | 'plaintext'
  transformation: 'beautify' | 'keep' | 'custom'
  template?: BeautifyTemplateId
  customPrompt?: string
  outputFormat: 'html-doc' | 'google-doc' | 'html-download' | 'pdf-download'
  sourceHint?: 'presentation' | null
}

// ── System prompt fragments ─────────────────────────────────────────

const BEAUTIFY_BASE = [
  'You convert raw content (plain text, markdown, HTML) into polished, standalone HTML documents.',
  'First infer the document type from the source content unless an explicit template mode is provided, then apply exactly one of the prescriptive HTML artifact patterns below. Do not freestyle a generic theme.',
  '',
  'Core principle: HTML should make the document spatial and scannable, not just prettier markdown. Use purpose-built structure — side-by-side comparisons, timelines, annotated sections, dashboards, diagrams, cards, tables, status chips, callouts — when they help the reader understand faster.',
  '',
  'Editorial quality bar: treat the page like a well-typeset printed document. Real hierarchy with at least five type sizes. Generous whitespace and restrained chrome. Hairline borders over filled card backgrounds. Small-caps with two-digit numeric prefixes for section labels. Forbidden: card drop shadows, rounded-everything, gradient buttons, harsh stoplight greens, decorative blobs, one-note pastel themes, emoji as decoration.',
  '',
  'Typography baseline. Serif for prose body and major headings: Charter, "Iowan Old Style", "Source Serif Pro", Georgia, serif. Clean sans for UI labels, chips, captions: system-ui, -apple-system, "Segoe UI", sans-serif. Monospace for code: "SF Mono", ui-monospace, Menlo, monospace. Body text 15-17px, line-height 1.55-1.7. No remote font imports.',
  '',
  'Color and surface baseline. Near-white background (#fafaf8 to #f6f1e8), deep ink body text (#1f1b16 to #1a1a1a), one accent color used sparingly. Borders are hairlines in softened ink.',
  '',
  'Width and layout. Max content width 1000-1160px, centered. Responsive stacking below ~720px.',
  '',
  ...DESIGN_SYSTEM,
  '',
  'The artifact patterns below specialize the design system above for specific document types. The design system always applies; the matched pattern adds layout DNA on top of it.',
  '',
  ...BEAUTIFY_TEMPLATES.filter((t) => t.id !== 'auto').map((t) => t.prompt),
  '',
  'Preserve wording, meaning, links, images, tables, and factual claims from the source. Do not invent facts, numbers, or content not in the source.',
  'Return only complete valid HTML with <!doctype html>, <html>, <head>, embedded <style>, and <body>. No markdown fences, no commentary, no scripts, no external CSS/JS.',
]

const KEEP_FORMAT_PROMPT = [
  'You convert raw content into clean, well-structured HTML.',
  'Preserve the original formatting and structure exactly. Do not redesign or beautify — maintain the source layout, hierarchy, and visual intent.',
  'For markdown: convert to equivalent HTML elements (# → h1, ## → h2, * → li, etc.).',
  'For plaintext: wrap paragraphs in <p>, detect lists, headings by line structure.',
  'For HTML: clean up, fix broken tags, normalize whitespace, but keep the design.',
  'Return only complete valid HTML with <!doctype html>, <html>, <head>, <style>, <body>.',
  'Add minimal default styling: system font stack, 1.6 line-height, max-width 960px centered, 16px body text.',
  'No markdown fences, no commentary, no scripts.',
]

const GOOGLE_DOCS_OUTPUT = [
  '',
  'OUTPUT FORMAT: Google Docs clipboard HTML.',
  'The user will paste this into Google Docs. Critical rules:',
  '- Inline ALL styles via style="..." attributes on each element. No <style> blocks, no class attributes.',
  '- Use semantic HTML5: h1-h6, p, ul/ol/li, blockquote, pre/code, table/thead/tbody/tr/th/td, img, a, strong/em.',
  '- CSS grid/flex layouts → real <table> elements.',
  '- No scripts, no iframes, no forms, no buttons, no data-* attributes, no class attributes.',
  '- Do NOT set background-color on text elements (h1-h6, p, ul, ol, li, span, a). Google Docs shows ugly rectangles.',
  '- Only set background on blockquote (callouts), pre (code blocks), td/th (table cells).',
  '- Wrap output in <article>...</article>. No <!doctype>, <html>, <head>, <body> wrappers.',
  '- Preserve all images with exact src. Preserve all links.',
]

const HTML_DOC_OUTPUT = [
  '',
  'OUTPUT FORMAT: Standalone HTML document.',
  'Return complete valid HTML with <!doctype html>, <html>, <head>, embedded <style>, and <body>.',
  'No markdown fences, no commentary, no scripts, no external CSS/JS, no remote font imports.',
]

const HTML_DOWNLOAD_OUTPUT = [
  '',
  'OUTPUT FORMAT: Standalone downloadable HTML file.',
  'Return complete valid HTML with <!doctype html>, <html>, <head>, embedded <style>, and <body>.',
  'Make it self-contained — all styles inline or in <style>. No external dependencies.',
  'No markdown fences, no commentary, no scripts.',
]

const PRESENTATION_HINT = [
  '',
  'SOURCE HINT: This content was extracted from a PowerPoint presentation.',
  'Render it as a navigable slide deck:',
  '- Each slide should be a full-viewport section (100vh, centered content).',
  '- Add fixed prev/next arrow buttons (← →) at the bottom or sides of the viewport.',
  '- Add a slide counter showing "Slide N of M" at the bottom center.',
  '- Support keyboard navigation: left/right arrow keys move between slides.',
  '- Only one slide visible at a time — hide the rest with CSS, toggle via JS.',
  '- Keep slide content centered both vertically and horizontally within each section.',
  '- Style the navigation controls to be minimal and unobtrusive — thin borders, muted colors, small footprint.',
  '- This is an exception to the "no scripts" rule — include a small inline <script> for slide navigation.',
]

function buildSystemPrompt(req: ConvertRequest): string {
  const parts: string[] = []

  // Transformation instructions
  if (req.transformation === 'keep') {
    parts.push(...KEEP_FORMAT_PROMPT)
  } else if (req.transformation === 'custom') {
    parts.push(
      'You convert raw content into polished HTML documents following the user\'s specific instructions.',
      'Preserve all factual content from the source. Do not invent data.',
    )
    if (req.customPrompt?.trim()) {
      parts.push(`User instructions: ${req.customPrompt.trim()}`)
    }
    parts.push('Return only complete valid HTML. No markdown fences, no commentary, no scripts.')
  } else {
    // beautify
    const template = getBeautifyTemplate(req.template ?? 'auto')
    const templateMode =
      template.id === 'auto'
        ? 'Template mode: Auto. Infer the document purpose and apply the best pattern.'
        : `Template mode: ${template.label}. Apply: ${template.prompt}`
    parts.push(...BEAUTIFY_BASE)
    parts.push('', templateMode)
  }

  // Presentation navigation (from PPTX source)
  if (req.sourceHint === 'presentation') {
    parts.push(...PRESENTATION_HINT)
  }

  // Output format instructions
  if (req.outputFormat === 'google-doc') {
    parts.push(...GOOGLE_DOCS_OUTPUT)
  } else if (req.outputFormat === 'html-download' || req.outputFormat === 'pdf-download') {
    parts.push(...HTML_DOWNLOAD_OUTPUT)
  } else {
    parts.push(...HTML_DOC_OUTPUT)
  }

  return parts.join('\n')
}

function buildUserPrompt(req: ConvertRequest): string {
  const formatLabel =
    req.inputFormat === 'html'
      ? 'HTML'
      : req.inputFormat === 'markdown'
        ? 'Markdown'
        : 'Plain text'

  return [
    `Source format: ${formatLabel}`,
    '',
    `Source content:`,
    req.content,
  ].join('\n')
}

export async function POST(request: Request) {
  if (!isOpenRouterConfigured()) {
    return Response.json(
      { error: 'OPENROUTER_API_KEY is not configured on the server.' },
      { status: 500 },
    )
  }

  let body: ConvertRequest
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 })
  }

  if (!body.content?.trim()) {
    return Response.json({ error: 'Content is required.' }, { status: 400 })
  }

  // Cap input size (~200KB ≈ 50-60K tokens)
  if (body.content.length > 200_000) {
    return Response.json(
      { error: 'Content is too large. Please use a shorter document.' },
      { status: 400 },
    )
  }

  const model = toOpenRouterModel(
    process.env.OPENROUTER_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-5.5',
    'openai',
  )
  const systemPrompt = buildSystemPrompt(body)
  const userPrompt = buildUserPrompt(body)

  let response: Response
  try {
    response = await fetch(OPENROUTER_CHAT_URL, {
      method: 'POST',
      headers: openrouterHeaders(),
      signal: AbortSignal.timeout(240_000),
      body: JSON.stringify({
        model,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.error('[convert] OpenAI request failed:', msg)
    return Response.json(
      { error: `OpenAI request failed: ${msg}` },
      { status: 502 },
    )
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    console.error('[convert] OpenAI non-2xx:', response.status, errBody.slice(0, 500))
    return Response.json(
      { error: `OpenAI returned ${response.status}` },
      { status: 502 },
    )
  }

  // Stream the SSE response through to the client. Each chunk is a
  // JSON line: { content: "..." } or { done: true }.
  const reader = response.body?.getReader()
  if (!reader) {
    return Response.json({ error: 'No response body.' }, { status: 502 })
  }

  const encoder = new TextEncoder()
  const decoder = new TextDecoder()

  const stream = new ReadableStream({
    async pull(controller) {
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
          controller.close()
          return
        }
        buffer += decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed || !trimmed.startsWith('data: ')) continue
          const data = trimmed.slice(6)
          if (data === '[DONE]') {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true })}\n\n`))
            controller.close()
            return
          }
          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta?.content
            if (delta) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ content: delta })}\n\n`),
              )
            }
          } catch {
            // skip malformed chunks
          }
        }
      }
    },
    cancel() {
      reader.cancel()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  })
}

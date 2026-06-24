/**
 * Shared beautify/convert prompt assembly + a non-streaming generator.
 *
 * The system-prompt fragments here are the single source of truth for turning
 * raw content into a polished, design-system-driven HTML document. Both the
 * streaming `POST /api/convert` route and the one-shot
 * `POST /api/v1/docs/beautify` route build on these.
 */
import {
  BEAUTIFY_TEMPLATES,
  getBeautifyTemplate,
  type BeautifyTemplateId,
} from '@/lib/beautify-templates'
import { DESIGN_SYSTEM } from '@/lib/design-system'

export type ConvertRequest = {
  content: string
  inputFormat: 'html' | 'markdown' | 'plaintext'
  transformation: 'beautify' | 'keep' | 'custom'
  template?: BeautifyTemplateId
  customPrompt?: string
  outputFormat: 'html-doc' | 'google-doc' | 'html-download'
  sourceHint?: 'presentation' | null
  /** Extra system-prompt lines appended in beautify mode (e.g. diagram emphasis). */
  extraInstructions?: string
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

/**
 * Diagram-forward emphasis for the "send a web page to the editor" flow. The
 * design system already permits diagrams; this makes them a first-class
 * expectation so captured articles arrive with explanatory visuals.
 */
export const DIAGRAM_EMPHASIS = [
  'DIAGRAM EMPHASIS: This document should explain its ideas visually, not only in prose.',
  'Wherever the content describes a process, sequence, architecture, hierarchy, comparison, cause/effect, timeline, or set of relationships, add a hand-authored inline <svg viewBox="..." width="100%"> diagram (flowchart, annotated schematic, comparison grid, or timeline) that makes the idea clear at a glance.',
  'Include at least one substantial explanatory diagram whenever the content plausibly supports it. Label every box and arrow, use a consistent restrained color code, and keep diagrams legible and aligned to the document\'s palette.',
  'Also use lightweight visual structure — metric cards, callouts, comparison tables, and step lists — to break up long prose.',
  'Never use external diagram or charting libraries (no Mermaid, Chart.js, D3). Inline SVG and styled HTML/CSS only, so the document stays fully self-contained.',
].join('\n')

export function buildBeautifySystemPrompt(req: ConvertRequest): string {
  const parts: string[] = []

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
    if (req.extraInstructions?.trim()) {
      parts.push('', req.extraInstructions.trim())
    }
  }

  if (req.sourceHint === 'presentation') {
    parts.push(...PRESENTATION_HINT)
  }

  if (req.outputFormat === 'google-doc') {
    parts.push(...GOOGLE_DOCS_OUTPUT)
  } else if (req.outputFormat === 'html-download') {
    parts.push(...HTML_DOWNLOAD_OUTPUT)
  } else {
    parts.push(...HTML_DOC_OUTPUT)
  }

  return parts.join('\n')
}

export function buildBeautifyUserPrompt(req: ConvertRequest): string {
  const formatLabel =
    req.inputFormat === 'html'
      ? 'HTML'
      : req.inputFormat === 'markdown'
        ? 'Markdown'
        : 'Plain text'

  return [`Source format: ${formatLabel}`, '', `Source content:`, req.content].join('\n')
}

/** Strip an accidental ```html … ``` fence the model may wrap output in. */
function stripCodeFence(html: string): string {
  const trimmed = html.trim()
  const fence = trimmed.match(/^```(?:html)?\s*\n([\s\S]*?)\n?```$/i)
  return (fence ? fence[1] : trimmed).trim()
}

/**
 * One-shot (non-streaming) beautify: returns the complete generated HTML
 * document. Throws on missing key / upstream error.
 */
export async function generateBeautifiedHtml(req: ConvertRequest): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY is not configured on the server.')
  }

  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.5'
  const systemPrompt = buildBeautifySystemPrompt(req)
  const userPrompt = buildBeautifyUserPrompt(req)

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(240_000),
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  })

  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    throw new Error(`OpenAI returned ${response.status}: ${errBody.slice(0, 300)}`)
  }

  const data = await response.json()
  const html: string = data.choices?.[0]?.message?.content ?? ''
  if (!html.trim()) {
    throw new Error('OpenAI returned an empty document.')
  }
  return stripCodeFence(html)
}

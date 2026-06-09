export type BeautifyTemplateId =
  | 'auto'
  | 'google-docs'
  | 'product-spec'
  | 'meeting-notes'
  | 'executive-memo'
  | 'research-report'
  | 'status-report'
  | 'incident-postmortem'
  | 'options-comparison'
  | 'technical-artifact'
  | 'design-board'
  | 'slide-deck'
  | 'one-pager'
  | 'readable-document'

export type BeautifyTemplate = {
  id: BeautifyTemplateId
  label: string
  description: string
  prompt: string
}

export const BEAUTIFY_TEMPLATES: BeautifyTemplate[] = [
  {
    id: 'auto',
    label: 'Auto',
    description: 'Let AI detect the document purpose and choose the best layout.',
    prompt: 'Auto mode. Infer the document purpose from the source and apply exactly one of the listed artifact patterns.',
  },
  {
    id: 'google-docs',
    label: 'Google Docs',
    description: 'Clean, familiar Google Docs aesthetic — elevated with beautiful formatting.',
    prompt: 'Google Docs style -> a clean, professional document that feels like a beautifully formatted Google Doc. Pure white (#ffffff) background, Google blue (#1a73e8) as the sole accent for links, borders, and highlights. Typography: system-ui / -apple-system / "Segoe UI" sans-serif stack only — no serifs, no remote fonts. Title at 26px semibold, H1 at 22px, H2 at 18px, H3 at 16px, body at 14-15px, all in #202124 (Google dark gray). Line-height 1.5-1.6. Max content width 816px centered (matching GDocs page width). Margins: 72px top, 96px sides at desktop. Headings have 24px top margin, 8px bottom. Paragraphs have 12px spacing. Lists are indented with standard bullets/numbers, 6px between items. Tables: 1px solid #dadce0 borders, #f8f9fa header background, 8px 12px cell padding. Blockquotes: left border 3px solid #1a73e8, #f1f3f4 background, 12px padding. Code: inline gets #f1f3f4 background with 2px 6px padding in monospace; code blocks get #f8f9fa background with 16px padding. Horizontal rules: 1px solid #dadce0. Links: #1a73e8 with underline on hover. No decorative elements, no cards, no gradients, no shadows, no rounded corners beyond 4px on code blocks. The beauty comes from perfect spacing, consistent type scale, and restraint. It should look like someone who really cares about formatting made this in Google Docs.',
  },
  {
    id: 'product-spec',
    label: 'Product spec',
    description: 'A structured PRD/spec with goals, requirements, risks, and readiness.',
    prompt: 'PRD / spec / product requirements -> structured product spec. Clean neutral work-doc palette: near-paper background, slate body, restrained teal or steel-blue accent. Compact summary band at the top, then problem / goals / non-goals, requirements as numbered cards with hairline borders, a decision table, risks and open questions, implementation and readiness sections. Dense and professional, not decorative.',
  },
  {
    id: 'meeting-notes',
    label: 'Meeting notes',
    description: 'Decisions, action items, discussion notes, and follow-ups.',
    prompt: 'Meeting notes -> operational notes layout. Slightly warm white background, muted sage-green for decisions, muted amber for action items. Lead with date and attendees if present, then sections for decisions, action items with owner and date chips, discussion notes, follow-ups. Compact and scannable in under a minute.',
  },
  {
    id: 'executive-memo',
    label: 'Executive memo',
    description: 'A board-ready memo with recommendation, options, tradeoffs, and next steps.',
    prompt: 'Strategy memo / executive memo -> executive brief. Editorial styling with a serif title at strong scale, generous whitespace, dark text, one muted accent (clay terracotta or muted indigo works well). Executive summary, recommendation, context, options and tradeoffs, risks, next steps. Board-ready, not landing-page.',
  },
  {
    id: 'research-report',
    label: 'Research report',
    description: 'A navigable report with takeaways, evidence, and comparison tables.',
    prompt: 'Research / report / learning explainer -> navigable report. Academic-editorial layout with an anchored or sticky table of contents, evidence cards, comparison tables, a marginalia glossary where the source supports it, key takeaways, section summaries. One calm accent color and clear hierarchy.',
  },
  {
    id: 'status-report',
    label: 'Status report',
    description: 'A dashboard-style update with shipped, slipped, blocked, and next sections.',
    prompt: 'Status report / weekly update -> dashboard report. Crisp utilitarian palette. Status chips, progress bars and small CSS-only charts when supported by source numbers, grouped sections for shipped / slipped / blocked / next, a risks table. Sober; avoid the marketing dashboard look.',
  },
  {
    id: 'incident-postmortem',
    label: 'Incident / postmortem',
    description: 'A serious impact summary, timeline, root cause, and follow-up checklist.',
    prompt: 'Incident / postmortem -> incident timeline. Serious neutral palette with muted red and orange used only for severity. Lead with impact and status, then a minute-by-minute vertical timeline with precise timestamps, root cause, contributing factors, resolution, follow-up checklist with owners and due dates. Do not make it playful; no celebratory accents.',
  },
  {
    id: 'options-comparison',
    label: 'Options comparison',
    description: 'Side-by-side options, tradeoffs, recommendation, and decision criteria.',
    prompt: 'Planning / exploration / options -> side-by-side option comparison. Cards or columns for each option, typically two to four, visible tradeoffs as Pro/Con lists or short tables, a recommendation callout that takes a position, decision criteria, next-step timeline. Palette helps comparison, not decoration; one accent, rely on layout.',
  },
  {
    id: 'technical-artifact',
    label: 'Technical artifact',
    description: 'A technical review or module explainer with code, annotations, and severity tags.',
    prompt: 'Code / technical review / module understanding -> technical artifact. Light code-review neutrals with muted green / red / amber semantic accents. Monospace snippets in subtly tinted blocks, annotated blocks with margin notes, module maps using CSS or inline SVG boxes and arrows where useful, severity tags as small pills (nit, question, blocker), file/path pills, callouts.',
  },
  {
    id: 'design-board',
    label: 'Design board',
    description: 'A design-system board with swatches, type scale, components, and states.',
    prompt: 'Design / design system / component documentation -> design board. The one pattern where palette may be more visual, since the document is about visual tokens. Token swatches in a grid, type scale samples at real sizes, component or state contact sheets, spacing examples, copyable-looking labels. Still organized, still hairlines over heavy chrome.',
  },
  {
    id: 'slide-deck',
    label: 'Slide deck',
    description: 'A full-screen scroll-snapping deck for presentation material.',
    prompt: 'Presentation / slide deck / pitch / workshop material -> full slide-deck artifact, not a report. Use one full-viewport <section class="slide"> per source slide or major slide-like unit, each with an inner wrapper such as .slide-inner. The body should use scroll-snap-type: y mandatory; each .slide should be 100vw by 100vh or min-height: 100vh, scroll-snap-align: start, and center its content. Favor sparse, presenter-friendly composition: big serif headlines, short supporting text, strong negative space, status chips, metrics, comparison grids, timeline slides, decision slides, and occasional inverted/dark slides when useful. Include visible slide numbers or a small footer/counter as static HTML/CSS. Do not output a generic long memo for slide-like material.',
  },
  {
    id: 'one-pager',
    label: 'One-pager',
    description: 'A polished public-facing or sales-style page when the content supports it.',
    prompt: 'Sales / public-facing / one-pager -> polished one-pager, only if the source clearly supports external or public framing. Tasteful hero with strong typography, proof or value sections, feature blocks, CTA-like elements. No marketing fluff. Do not invent benefits, metrics, or testimonials that are not in the source.',
  },
  {
    id: 'readable-document',
    label: 'Readable document',
    description: 'A simple editorial document with clear hierarchy, callouts, and sections.',
    prompt: 'Uncertain / general document -> polished readable document. Simple magazine/report layout with title, brief summary, clear sections, pull quotes or callouts for important points, tables or lists where source content supports them.',
  },
]

export function getBeautifyTemplate(id: BeautifyTemplateId): BeautifyTemplate {
  return BEAUTIFY_TEMPLATES.find((template) => template.id === id) ?? BEAUTIFY_TEMPLATES[0]
}

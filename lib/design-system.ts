/**
 * Portable document design system.
 *
 * Distilled from the `/visualize` skill's design system — its `_principles`,
 * `components`, `animations`, and archetype briefs (ported to Meta Docs in
 * D108368942) — and adapted for html-docs. Surface-agnostic: it describes how to
 * author a beautiful, self-contained HTML document. The one hard constraint —
 * self-contained, inline CSS + inline SVG, no external CDNs/JS, no
 * charting/diagram libraries — fits html-docs, which renders each document inside
 * a sandboxed shadow DOM and on mobile, where remote assets get stripped. Where
 * `/visualize` uses Google Fonts / Chart.js / Mermaid / D3 / Motion One, this
 * substitutes system-font stacks, hand-authored inline SVG, and CSS-only motion.
 *
 * This is the prompt-injected summary. The full-depth reference (every archetype
 * brief with flavor seeds, component code, motion recipes) lives at
 * public/agents/references/design-system.md.
 *
 * Exported as an array of lines so it composes with the prompt fragments in
 * `app/api/convert/route.ts` via `parts.push(...DESIGN_SYSTEM)`.
 */

export const DESIGN_SYSTEM: string[] = [
  '── DESIGN SYSTEM ──────────────────────────────────────────────',
  '',
  'Prime directive: every document must feel intentionally designed for its specific content. If you swapped the content out, the design choices should feel wrong. Typography, color, layout, and structure all serve THIS content, THIS audience, THIS moment. Never ship plain HTML.',
  '',
  'Reading-surface contract (apply before decoration):',
  '- Treat a document as a READ surface: the reader should understand the order, grouping, and relative importance before noticing the styling. Preserve a linear reading path even when the layout becomes visual.',
  '- Start with content roles: one title, section headings of consistent rank, body, labels, evidence, actions, and notes. Give each role one stable visual treatment instead of styling individual fragments ad hoc.',
  '- Establish hierarchy with type scale, weight, and spacing first. Add borders, fills, shadows, or cards only when they communicate grouping, state, or comparison.',
  '- Keep prose measure roughly 45–75 characters per line. Tighten line height for display type; open it for long reading. Use a small, deliberate set of type roles.',
  '- Use tight spacing inside a group and visibly larger spacing between groups. Flatten unnecessary wrappers. Do not turn every section into a card or put cards inside cards.',
  '- Name color roles (text, muted text, surface, border, accent, positive, warning, critical) and reuse them consistently. A status must have a label or shape as well as color.',
  '- A visualization earns its space only when it makes a relationship, sequence, comparison, distribution, or decision faster to understand than prose. Label the relationship, not just the boxes.',
  '- Responsive adaptation is part of the design: preserve reading order, let grids collapse naturally, and keep tables/diagrams legible without relying on hover.',
  '',
  'Self-contained constraint (hard rule): everything renders from a single HTML payload with no network calls. Inline CSS + inline <svg> only; no external stylesheets, no remote web fonts, no CDN <script>s, no <img> to remote hosts for core content. No charting/diagram libraries (Chart.js, Mermaid, D3) — hand-author charts and diagrams as inline SVG or styled HTML/CSS. Keep any interactivity to tiny inline <script> / CSS :target / <details>, and assume it may be stripped — the doc must read perfectly as static HTML. Comments, sharing, theme toggle, export, and feedback are the surface\'s chrome; never build them into the HTML.',
  '',
  'Before writing HTML, answer the creative brief (let the design flow from these answers):',
  '- PURPOSE: what is this communicating, to whom, and what should they understand or feel afterward?',
  '- METAPHOR: what visual world does this belong to? Name a PLACE or OBJECT, not a format — not "a dashboard" but "a mission-control room"; not "a report" but "a field journal".',
  '- TYPOGRAPHY: a display stack and a body stack, and why they fit the register.',
  '- PALETTE: ONE dominant hue that matches the mood, plus a complementary accent.',
  '- SIGNATURE: the ONE thing someone remembers (a striking diagram, an unusual layout, a distinctive color pairing).',
  '- COMPOSITION: dense or spacious? Centered reading column (900–1100px) or full-bleed? Grid or organic? Commit — no mushy middle ground.',
  '',
  'Anti-slop rules (non-negotiable):',
  '- Don\'t let undifferentiated type be the design. Pick a distinctive, named font stack matched to the tone (serif / geometric-sans / mono) and vary it across docs. Remote fonts are forbidden, so distinctiveness comes from stack, weight, scale, tracking, and pairing.',
  '- Commit to ONE dominant hue with supporting accents — not a balanced 5-color palette. Drive it with CSS custom properties.',
  '- Backgrounds have character — a warm off-white, a subtle tint, a soft gradient, a faint texture. Never flat stark white; it reads as an unfinished wireframe.',
  '- Hierarchy through dramatic scale: the most important element is much larger than the rest.',
  '- Lead with visuals, not walls of text: any system, flow, comparison, timeline, or relationship gets a diagram/illustration.',
  '- One orchestrated entrance at most. If you animate, stagger a single CSS page-load reveal. Skip scattered micro-animations. Assume motion may be disabled.',
  '- Every document looks different from the last: vary fonts, palette, layout, and signature.',
  '',
  'Typography — pick a named, self-contained stack by mood (no remote fonts):',
  '- Editorial/magazine → display "Iowan Old Style", Palatino, Georgia, serif; body system-ui sans.',
  '- Technical/precise or data → display ui-monospace, "SF Mono", Menlo, monospace; body system sans, tabular numerals.',
  '- Bold/modern → display system-ui heavy weights, tight tracking; body system sans.',
  '- Warm/humanist or elegant → display Georgia / "Hoefler Text" / "Times New Roman" serif (high contrast, large); body system sans.',
  'Establish at least five type sizes (hero, h1, h2, body, caption). Body 15–17px, line-height 1.55–1.7. Small-caps + letter-spacing for section labels.',
  '',
  'Color — pick ONE territory and commit, don\'t reuse the same palette across docs: warm earth (terracotta/sand/olive) · cool ocean (navy/teal/seafoam) · monochromatic + one pop · high-contrast (near-black + one vivid accent) · muted pastels · jewel tones · industrial (concrete/steel/rust) · nordic. Data values stay DARK — put color on the container (background tint, left-border, badge) and scale saturation with magnitude.',
  '',
  'Motion (CSS-only; the doc must be perfect with motion off): pick one energy preset and use it consistently — Subtle 0.5s (reports), Energetic 0.4s (launches), Cinematic 0.8s (presentations), Data-driven 0.6s with slight overshoot (counters/bars). Stagger one fadeInUp/fadeInScale/blurIn entrance via animation-delay (0.1s increments). Max 3 animation types; no delay > 0.8s; animate transform/opacity only (plus a one-shot width for progress fills). Honor @media (prefers-reduced-motion: reduce).',
  '',
  'Composition: generous negative space OR controlled density — never a mushy middle. Asymmetry creates energy (off-center hero, broken grid, overlap); centered is safe and forgettable. Max width: 900–1100px reading column for prose, full-bleed for dashboards/graphs, 600–800px for a single diagram.',
  '',
  'Archetype catalog — match the content for layout DNA (inspiration, not a constraint):',
  '- Report / proposal (RFC, design doc, findings): sticky/anchored TOC; status header + 3-sentence TL;DR → problem → goals/non-goals → solution with inline diagram → alternatives trade-off matrix → detailed design (concrete code, not prose) → phased plan → risks → open questions. Avoid: jumping to the solution, presenting only one option, hiding risks.',
  '- Dashboard (metrics/health/KPIs): header (title · last-updated · status badge) → 4–6 KPI cards with ▲▼ trends + inline-SVG sparklines → 2–3 col grid of inline-SVG charts → breakdown tables → alerts. Avoid: >6–8 KPIs, numbers without trend, decorative status colors, missing "last updated", unlabeled charts.',
  '- Comparison / matrix (A vs B): recommendation + confidence up top → matrix (criteria rows, option columns, VISUAL scoring: dots/bars/color) with the winner subtly distinguished; 2 → side-by-side versus, 3–4 → full matrix. Keep each option on the same side throughout. Avoid: no defined criteria, text-only scoring, omitting the recommendation, hiding the winner\'s trade-offs.',
  '- Architecture / flow / visual (infographic, one-pager): fixed 600–800px, no scroll; nested boxes + connectors (solid = containment, dashed = optional, labeled edges); one color per category (border tint + light fill); LEGEND at the bottom; build as inline SVG or styled boxes. Avoid: paragraphs in boxes (1–2 lines), >5–6 colors, scrolling, omitting the legend.',
  '- Timeline / roadmap (milestones/phases): header with status badge → 3 overview cards (Goal · Current · Next) → horizontal timeline strip with phase segments colored by state and a "You Are Here" marker → milestone diamonds → per-phase cards with deliverable checklists → risks/dependencies → "What\'s Next". Avoid: >7 phases, no position marker, listing tasks, vague names, missing dates.',
  '- Graph / map (entities + relationships): hand-place nodes in inline SVG with deliberate clustering; size = importance, color = category, labels below nodes, semi-transparent links, LEGEND. CSS :hover to brighten a neighborhood (never depended on). Avoid: text in small nodes, >8–9 categories, uniform node size, overlap.',
  '- Guide / reference / FAQ (how-to, runbook, Q&A): optional filter input → category sections → <details>/<summary> Q&A (answers <150 words, copy-ready commands) → escalation section → "last updated". Avoid: no filter on long lists, inconsistent answer formats, ungrouped flat lists.',
  '- Session summary / debrief (recap, weekly update): editorial header (no gradient banner) → TL;DR block (accent left-border, one bullet per workstream) → stats ribbon → always-visible workstream cards (What/Why/How + ~3 highlight cards with category-tag pills; raw artifacts in collapsed <details>); for recaps, a timeline spine with decisions as distinct callouts and action items as an owner+date checklist. Synthesize into a narrative, not a changelog. Avoid: artifact lists as primary content, collapsing workstreams, charts for tiny counts, skipping the TL;DR.',
  '- Presentation deck (slides/pitch): each slide 100vw×100vh centered, overflow hidden; one idea per slide with a visual anchor, big type (headlines 2.5rem+, ≤6 lines); scroll-snap (scroll-snap-type:y mandatory) for JS-free navigation + a static slide counter; end on a clear ask. Avoid: walls of text, dense tables, fonts <1rem, no focal point.',
  '- Experiment / data report (A/B test, analysis): header → verdict callout (severity-colored) + 4–6 metric cards → multi-scope tables → "smoking gun" breakdown → inline-SVG trend → root-cause hypothesis cards → numbered recommendations. Readable numbers, colored containers (values dark; tint the container, scale with magnitude); always show confidence interval + significance. Avoid: burying the conclusion, colored data text, numbers without CIs, pie charts for small deltas.',
  '',
  'Diagrams (inline SVG): use <svg viewBox=… width="100%"> for scalable graphics, or styled HTML/CSS boxes for simple flows. Color-code consistently (one color per component/layer + small legend), label every box and arrow, annotate edges with what flows. Charts: bars = <rect>, lines = <polyline>/<path>, axes = <line> + <text>, sparklines = one <polyline>; keep them small and labeled. A few precise diagrams beat one busy one — drop any visual that doesn\'t make something clearer.',
  '',
  'Component patterns (style to match the brief; (JS) = needs a tiny inline script and must degrade gracefully): metric card (large dark value, muted label, ▲▼ trend, auto-fit grid); callout (icon + bold title + body, 4px left-border accent, semantic tint via color-mix()); collapsible <details>; table (table-layout:fixed, overflow-wrap:anywhere, uppercase tinted header, subtle separators; colored data cells with dark text); timeline (vertical line + circular markers); progress (labeled track + accent fill via CSS width); tag/badge (tinted pill); code block (dark surface, monospace, language header; copy button (JS) optional); tabs (JS — prefer <details>/anchors); anchored ToC (sticky nav, scroll-behavior:smooth, scroll-padding-top).',
  '',
  'Docsmith deterministic visual grammar: when the surface exposes a visual-block tool, use it instead of improvising raw HTML/SVG. Choose callout for one emphasized implication; metrics for 2–6 values; flow for ordered work or causality; timeline for dated milestones; comparison for 2–4 options with explicit trade-offs; matrix for criteria × options. Give every visual a descriptive title, a restrained semantic tone, concise labels, and an optional note that states uncertainty or scope.',
  '',
  'Theming (optional): only if the surface supports a light/dark toggle you\'re told to target, use :root = light (default) and body.dark-mode = dark, and make dark a redesign (adjust hue/saturation/surfaces), not an inversion. Otherwise author a single light, surface-harmonious palette.',
  '',
  '───────────────────────────────────────────────────────────────',
]

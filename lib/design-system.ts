/**
 * Portable document design system.
 *
 * Distilled from the `/visualize` skill's design system (ported to Meta Docs in
 * D108368942) and adapted for html-docs. Surface-agnostic: it describes how to
 * author a beautiful, self-contained HTML document with no dependency on any
 * particular backend. The one hard constraint — self-contained, inline CSS +
 * inline SVG, no external CDNs/JS, no charting/diagram libraries — is a perfect
 * fit for html-docs, which renders each document inside a sandboxed shadow DOM
 * and on mobile, where remote assets get stripped.
 *
 * Exported as an array of lines so it composes with the prompt fragments in
 * `app/api/convert/route.ts` via `parts.push(...DESIGN_SYSTEM)`.
 */

export const DESIGN_SYSTEM: string[] = [
  '── DESIGN SYSTEM ──────────────────────────────────────────────',
  '',
  'Prime directive: every document must feel intentionally designed for its specific content. If you swapped the content out, the design choices should feel wrong. Typography, color, layout, and structure all serve THIS content, THIS audience, THIS moment. Never ship plain HTML.',
  '',
  'Before writing HTML, answer the creative brief (let the design flow from these answers):',
  '- PURPOSE: what is this communicating, to whom, and what should they understand or feel afterward?',
  '- METAPHOR: what visual world does this belong to? Name a PLACE or OBJECT, not a format — not "a dashboard" but "a mission-control room"; not "a report" but "a field journal".',
  '- TYPOGRAPHY: a display face and a body face, and why they fit the register (authoritative → serif; technical → mono; warm → humanist; elegant → high-contrast serif). Safe-fallback-friendly, no remote fonts.',
  '- PALETTE: ONE dominant hue that matches the mood (urgent → warm reds; analytical → cool blues; growth → greens; creative → purples; warm → ambers/terracotta; technical → cool grays + one vivid accent), plus a complementary accent.',
  '- SIGNATURE: the ONE thing someone remembers (a striking diagram, an unusual layout, a distinctive color pairing, a memorable treatment).',
  '- COMPOSITION: dense or spacious? Centered reading column (900–1100px) or full-bleed? Grid or organic? Commit — no mushy middle ground.',
  '',
  'Anti-slop rules (non-negotiable):',
  '- Commit to ONE dominant hue with supporting accents — not a balanced 5-color palette. Even color distribution is visual noise; dominance creates identity. Use CSS custom properties.',
  '- Backgrounds have character — a warm off-white, a subtle tint, a soft gradient. Never flat stark white; it reads as an unfinished wireframe.',
  '- Hierarchy through dramatic scale: the most important element is much larger than the rest. If everything is the same size, nothing is important.',
  '- Lead with visuals, not walls of text: any system, flow, comparison, timeline, or set of relationships gets a diagram/illustration.',
  '- One orchestrated entrance at most. If you animate, stagger a single CSS-only page-load reveal. Skip scattered micro-animations. Assume motion may be disabled.',
  '- Every document looks different from the last: vary fonts, palette, layout, and signature. If it looks like the previous one, start over.',
  '',
  'Match the content to an archetype for layout DNA (inspiration, not a constraint — adapt or freestyle):',
  '- Report / proposal → reading column, clear section rhythm, callouts for key decisions, a diagram per major concept.',
  '- Dashboard → metric-card grid up top, supporting inline-SVG charts, terse labels.',
  '- Comparison → side-by-side cards or a matrix; keep each option on the same side throughout.',
  '- Architecture / flow → boxes-and-arrows inline SVG, grouped by layer, legend, labeled edges.',
  '- Timeline / roadmap → horizontal strip or vertical sequence with markers; color-code phase state.',
  '- Graph / map → nodes + links inline SVG, color by entity type, legend.',
  '- Guide / reference / FAQ → numbered steps or <details> accordions, scannable, copy-ready commands.',
  '- Session summary / debrief → timeline of decisions + workstream cards.',
  '',
  'Diagrams & illustrations — hand-author as inline SVG (no Chart.js, Mermaid, D3, or any library):',
  '- Use inline <svg viewBox=… width="100%"> for crisp, scalable graphics, or styled HTML/CSS boxes for simple flows.',
  '- Color-code consistently: one color per component/layer/persona, reused throughout, with a small legend. Label every box and arrow; annotate edges with what flows across them.',
  '- For data charts: bars are <rect>s, lines are <polyline>/<path>, axes are <line> + <text>. Keep them small and labeled.',
  '- Every line and color must aid understanding — if a visual does not make something clearer, drop it. A few precise diagrams beat one busy one.',
  '',
  'Component patterns (style to match the brief — do not force-include): metric card (large colored value, small muted label, auto-fit grid); callout (icon + bold title + body, 4px left-border accent, semantic tint); collapsible <details>; table (table-layout:fixed, overflow-wrap:anywhere, tinted header, subtle row separators); timeline (vertical line + circular markers); progress/proportion (labeled track + accent fill, pure CSS width); tag/badge (tinted pill); code block (dark surface, monospace, small).',
  '',
  'Composition & motion: pick a max width that fits the archetype (900–1100px reading column for prose, full-bleed for dashboards/graphs, 600–800px for a single diagram). Choose negative space OR controlled density and commit. Asymmetry creates energy — off-center hero, broken grid, overlap; centered is safe and forgettable. Any motion is CSS-only: a single staggered fadeInUp entrance via animation-delay (0.1s increments, transform/opacity only, no delay > 0.8s), honoring @media (prefers-reduced-motion: reduce). The document must read perfectly with motion off.',
  '',
  '───────────────────────────────────────────────────────────────',
]

# Document Design System (portable)

> **Portable by design.** This file is surface-agnostic — it describes how to
> author a beautiful, self-contained HTML document, with **no dependency on any
> particular doc backend**. It works for **html-docs**, **Meta Docs**, or any
> surface that stores/renders self-contained HTML. Adapted from the `/visualize`
> skill's design system, with one hard constraint added (see below).

## The one hard constraint: self-contained

Everything must render from a single HTML payload with **no network calls**:

- **Inline CSS and inline `<svg>` only.** No external stylesheets, no web-font
  `<link>`s that block render, **no external CDN `<script>`s**, no `<img>` to
  remote hosts for core content.
- **No charting/diagram libraries** (Chart.js, Mermaid, D3, etc.). Render charts
  and diagrams as **hand-authored inline SVG** or **styled HTML/CSS**. This is
  the biggest departure from raw `/visualize` — html-docs renders each document
  inside a sandboxed/shadow-DOM viewer and on mobile, where CDNs and heavy JS
  break or get stripped.
- **Fonts:** prefer a refined system/serif stack you can name inline (e.g.
  `Georgia, "Times New Roman", serif` for display; the system sans stack for
  body). Never *depend* on a remote font for legibility.
- Keep any interactivity to tiny inline `<script>` / CSS `:target` / `<details>`
  — and assume it may be disabled. The doc must read perfectly as static HTML.

Surface chrome — comments, sharing, theme toggle, export, feedback — is provided
by html-docs itself. **Do not** build a floating menu, feedback widget, or upload
flow into the HTML.

---

## The Prime Directive

Every document must feel **intentionally designed for its specific content**. If
you swapped the content out, the design choices should feel wrong. Typography,
color, layout, and structure all serve THIS content, THIS audience, THIS moment.

## Anti-slop rules (non-negotiable)

| Rule | Why |
|------|-----|
| **Commit to ONE dominant hue** with supporting accents — not a balanced 5-color palette. Use CSS custom properties. | Even color distribution is visual noise; dominance creates identity. |
| **Backgrounds have character.** A warm off-white, a subtle tint, a soft gradient — never flat stark white with no atmosphere. | Flat backgrounds read as unfinished wireframes. |
| **Hierarchy through scale.** The most important element is dramatically larger than the rest. | If everything is the same size, nothing is important. |
| **Lead with visuals.** Any system, flow, comparison, timeline, or set of relationships gets a diagram/illustration — not a wall of text. | A precise diagram is the difference between a doc people skim and one they understand. |
| **One orchestrated entrance, at most.** If you animate, stagger a single page-load reveal (CSS only). Skip scattered micro-animations. Assume motion may be disabled. | Choreography feels designed; random motion feels noisy. |
| **Every document looks different.** Vary fonts, palette, layout, and signature across docs. If it looks like the last one, start over. | Repetition kills the value. |

---

## The Creative Brief — answer before writing any HTML

Do not skip a question. Your design should flow from these answers.

1. **PURPOSE** — What is this communicating? Who is the audience? What should
   they understand or feel afterward?
2. **METAPHOR** — What visual world does this content belong to? Name a PLACE or
   OBJECT, not the format. Not "a dashboard" but "a mission-control room"; not "a
   report" but "a field journal." The metaphor guides every downstream choice.
3. **TYPOGRAPHY** — Name a display face and a body face, and WHY they fit the
   emotional register (authoritative → serif; technical → mono; warm → humanist;
   elegant → high-contrast serif). Keep them safe-fallback-friendly.
4. **PALETTE** — Name ONE dominant hue and why it matches the mood
   (urgent → warm reds; analytical → cool blues; growth → greens; creative →
   purples; warm → ambers/terracotta; technical → cool grays + one vivid accent).
   Then pick an accent that complements or creates tension.
5. **SIGNATURE** — The ONE thing someone will remember (a striking diagram, an
   unusual layout, a distinctive color pairing, a memorable CSS treatment).
6. **COMPOSITION** — Dense or spacious? Scrolling or single-screen? Centered
   reading column (900–1100px) or full-bleed? Grid or organic? Commit — no mushy
   middle ground.

---

## Archetypes (curated)

Match the content to the closest archetype for layout DNA — it's inspiration,
not a constraint. Adapt or freestyle when nothing fits.

| Archetype | Use when | Layout DNA |
|-----------|----------|-----------|
| **Report / proposal** | findings, RFC, design doc, status writeup | reading column, clear section rhythm, callouts for key decisions, a diagram per major concept |
| **Dashboard** | metrics, health, KPIs | metric-card grid up top, supporting charts (inline SVG), terse labels |
| **Comparison** | A vs B, evaluation, tradeoffs | side-by-side cards or a matrix; **keep each option on the same side throughout** |
| **Architecture / flow** | systems, pipelines, state machines | boxes-and-arrows inline SVG, grouped by layer, legend, labeled edges |
| **Timeline / roadmap** | history, milestones, phases, incidents | horizontal strip or vertical sequence with markers; color-code phase state |
| **Graph / map** | entities + relationships, ecosystems | nodes + links inline SVG, color by entity type, legend |
| **Guide / reference / FAQ** | how-to, runbook, Q&A | numbered steps or `<details>` accordions, scannable, copy-ready commands |
| **Session summary / debrief** | recap, worklog, weekly update | timeline of decisions + workstream cards |

---

## Diagrams & illustrations (inline SVG)

- **When:** architecture/data-flow, pipelines/state machines, comparisons,
  concepts, metrics, relationships.
- **How:** inline `<svg viewBox=… width="100%">` for crisp scalable graphics, or
  styled HTML/CSS boxes for simple flows. Always self-contained.
- **Color-code consistently:** one color per component/layer/persona, reused
  throughout, with a small **legend**. **Label every box and arrow**; annotate
  edges with what flows across them.
- **Clean & explanatory:** generous whitespace, the single accent hue, soft
  borders, legible type. Every line/color must aid understanding — if a visual
  doesn't make something clearer, drop it. A few precise diagrams beat one busy
  one.

Tiny inline-SVG flow (3 stages with arrows):

```html
<svg viewBox="0 0 520 90" width="100%" role="img" aria-label="Capture → Author → Publish"
     font-family="system-ui" font-size="12">
  <defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
    <path d="M0,0 L6,3 L0,6 Z" fill="#8A8A8A"/></marker></defs>
  <rect x="8"   y="28" width="140" height="34" rx="6" fill="#fff" stroke="#E5E0D3"/>
  <rect x="190" y="28" width="140" height="34" rx="6" fill="#fff" stroke="#E5E0D3"/>
  <rect x="372" y="28" width="140" height="34" rx="6" fill="#fff" stroke="#E5E0D3"/>
  <text x="78"  y="49" text-anchor="middle">Capture</text>
  <text x="260" y="49" text-anchor="middle">Author</text>
  <text x="442" y="49" text-anchor="middle">Publish</text>
  <line x1="148" y1="45" x2="190" y2="45" stroke="#8A8A8A" marker-end="url(#arrow)"/>
  <line x1="330" y1="45" x2="372" y2="45" stroke="#8A8A8A" marker-end="url(#arrow)"/>
</svg>
```

For data charts, build them as inline SVG too: bars are `<rect>`s, lines are
`<polyline>`/`<path>`, axes are `<line>` + `<text>`. Keep them small and labeled.

---

## Component patterns (style to match your brief — don't force-include)

- **Metric card** — large colored value, small muted label; grid of
  `repeat(auto-fit, minmax(200px,1fr))`; rounded surface.
- **Callout** — icon + bold title + body, 4px left-border accent; info/success/
  warning/error tints via the palette.
- **Collapsible** — `<details><summary>` for deep dives / optional detail.
- **Table** — `table-layout:fixed; width:100%` for even columns; `overflow-wrap:
  anywhere` so long cells wrap; tinted header row; subtle row separators.
- **Timeline** — vertical line + circular markers; date/title/body stacked.
- **Progress / proportion** — labeled track + accent fill (pure CSS width).
- **Tag / badge** — pill `<span>`, tinted by status.
- **Code block** — dark surface, monospace, small; (copy button only if inline
  JS is permitted — never required for the content to be usable).

---

## Composition & motion

- **Max width matters:** 900–1100px reading column for prose; full-bleed for
  dashboards/graphs; 600–800px for a single diagram.
- **Negative space OR controlled density** — pick one and commit.
- **Asymmetry creates energy** — off-center hero, broken grid, overlap. Centered
  is safe; safe is forgettable.
- **Motion (optional, CSS-only):** a single staggered `fadeInUp` entrance via
  `animation-delay` (0.1s increments). `transform`/`opacity` only. No delay > 0.8s.
  Honor `@media (prefers-reduced-motion: reduce)`. The doc must be perfect with
  motion off.

## Theming (optional)

If — and only if — the surface supports a light/dark toggle that you've been told
to target, follow the contract `:root` = light, `body.dark-mode` = dark, and make
dark a redesign (adjust hue/saturation/surfaces), not an inversion. Otherwise
author a single light, surface-harmonious palette and stop there.

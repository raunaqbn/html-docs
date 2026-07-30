---
description: Reverse-engineer a beautiful Product Requirements Document (PRD) from this codebase and publish it as a shareable HTML doc
argument-hint: "[docs-api-endpoint] (optional — defaults to html-docs.com)"
---

Reverse-engineer a detailed, beautiful single-page Product Requirements Document (PRD)
from this codebase — inferring the product intent from what is actually built — then
publish it as a shareable HTML doc.

Publish target: `$1` — if empty, default to `https://www.html-docs.com/api/v1/docs`.

## 1. Explore first
Before writing anything, thoroughly explore the codebase to infer the PRODUCT, not just
the code. Identify:
- What the product does and the problem it solves (from README, routes, UI copy, models)
- Who the users are — distinct personas implied by roles, auth tiers, permissions
- Every user-facing feature and capability (walk the routes, pages, and components)
- The primary user journeys end-to-end (entry point → core action → outcome)
- Non-functional requirements visible in code (scale limits, performance hacks,
  security boundaries, accessibility, offline/real-time behavior)
- Constraints and dependencies (external services, platform requirements)
- Gaps and intent signals — TODOs, disabled features, comments, feature flags
Gather concrete evidence (real routes, components, table names). Delegate broad
searches to the Explore agent if the codebase is large.

When the "why" must be inferred, infer it from the "what" — but clearly mark inferred
intent and open assumptions rather than presenting them as fact.

## 2. Design system
Produce ONE self-contained HTML file (all CSS inline in `<style>`, no external CDNs,
no JS dependency — it must render correctly as a static page).

Visual style — clean, editorial, "Anthropic-like":
- Warm off-white/cream background (~#F0EEE6) with subtle radial-gradient tints
- Serif headings (Georgia stack), system sans-serif body text
- A single warm accent color (clay/coral ~#CC785C) for eyebrows, section numbers, links
- White cards with soft 1px borders, gentle shadows, generous whitespace
- A subtle dot-grid texture inside diagram/flow canvases

Dynamic color system — THIS IS KEY:
- Assign each persona, feature area, or priority tier its OWN distinct color (CSS vars)
- Use that color consistently EVERYWHERE it appears — cards, pills, flow steps,
  matrix cells, legend swatches — so the document reads as one coherent system
- Every diagram or matrix includes a small color legend

## 3. Diagrams & visual components
Build everything with styled HTML/CSS boxes (flexbox/grid) — not images, not ASCII:
- Persona cards — one per user type, color-coded, with goals + pain points
- User-journey step strips — numbered, left-to-right or top-down flows
- Feature inventory — grouped cards, each tagged with a priority tier (P0/P1/P2)
- A priority / effort-vs-impact matrix
- Success-metrics cards (the metric, why it matters; mark inferred targets clearly)
- Out-of-scope / known-limitations callouts
Add a callout box wherever an assumption or open question deserves emphasis.

## 4. Structure
A hero (product name, one-paragraph vision statement, status chips), then numbered
sections. Cover at minimum:
1. Overview & problem statement
2. Goals & non-goals
3. Target users & personas
4. Success metrics (mark which are inferred vs. evidenced)
5. Functional requirements — features as user stories ("As a __, I can __ so that __"),
   each tied to the real route/component that implements it, tagged P0/P1/P2
6. Key user journeys / flows
7. Non-functional requirements (performance, security, scale, accessibility)
8. Constraints, dependencies & assumptions
9. Out of scope & known limitations
10. Open questions & risks
End with a footer noting the PRD was reverse-engineered from the codebase, with a date.

## 5. Publish
Save the file locally but DO NOT commit it. POST it to the docs API and return the URL:

```bash
curl -sS -X POST '<ENDPOINT>?title=<URL-ENCODED TITLE>' \
  -H 'Content-Type: text/html' --data-binary @<file>.html
```

Be thorough and honest: a reverse-engineered PRD documents what the product IS today.
Distinguish clearly between what the code proves and what you inferred.

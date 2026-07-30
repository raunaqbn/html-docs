---
description: Generate a beautiful single-page architecture doc for this project and publish it as a shareable HTML doc
argument-hint: "[docs-api-endpoint] (optional — defaults to html-docs.com)"
---

Generate a detailed, beautiful single-page architecture document for this project,
then publish it as a shareable HTML doc.

Publish target: `$1` — if empty, default to `https://www.html-docs.com/api/v1/docs`.

## 1. Explore first
Before writing anything, thoroughly explore the codebase. Identify:
- Directory structure and the responsibility of each key file/module
- All routes/endpoints (exact paths) and their request/response contracts
- The data model — every table/collection, key columns, and relationships
- The core data flow (how a request/document/event moves through the layers)
- External services, auth flow, and real-time/async mechanisms
- The 5–10 most important architectural decisions and their trade-offs
Gather concrete details (real file names, function names, table names) — not summaries.
Delegate broad searches to the Explore agent if the codebase is large.

## 2. Design system
Produce ONE self-contained HTML file (all CSS inline in `<style>`, no external CDNs,
no JS dependency — it must render correctly as a static page).

Visual style — clean, editorial, "Anthropic-like":
- Warm off-white/cream background (~#F0EEE6) with subtle radial-gradient tints
- Serif headings (Georgia stack), system sans-serif body text
- A single warm accent color (clay/coral ~#CC785C) for eyebrows, section numbers, links
- White cards with soft 1px borders, gentle shadows, generous whitespace
- A subtle dot-grid texture inside every diagram canvas

Dynamic color system — THIS IS KEY:
- Assign each architectural layer/subsystem its OWN distinct color (define as CSS vars)
- Use that color consistently EVERYWHERE that layer appears — node borders, table
  headers, pills, flow labels, legend swatches — so diagrams read as one coherent system
- Every diagram includes a small color legend

## 3. Diagrams
Build every diagram with styled HTML/CSS boxes (flexbox/grid) — not images, not ASCII.
Reusable primitives:
- Layered "band" diagrams (horizontal colored bands) for the system overview
- "Node + connector arrow" flow diagrams for processes/data flow
- Color-coded mini-table cards with PK/FK markers for the data model (ERD)
- Numbered step strips for sequential flows (auth, request lifecycle)
- Feature/decision grids for trade-offs
Add a callout box wherever a non-obvious "why" deserves emphasis.

## 4. Structure
A hero (title, one-paragraph summary, tech-stack chips), then ~8–12 numbered sections —
each with a heading, a one-line subtitle, AND its own diagram. Cover at minimum:
system overview, core data flow, data model, the routes/API layer, real-time or async
behavior, auth, and key architectural decisions. End with a footer.

## 5. Publish
Save the file locally but DO NOT commit it. POST it to the docs API and return the URL:

```bash
curl -sS -X POST '<ENDPOINT>?title=<URL-ENCODED TITLE>' \
  -H 'Content-Type: text/html' --data-binary @<file>.html
```

Be thorough and accurate — every label must reflect the real codebase.

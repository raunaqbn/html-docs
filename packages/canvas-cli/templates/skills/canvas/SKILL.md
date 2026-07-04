---
name: canvas
description: Render deliverables into this session's live Session Canvas doc. Use when session context includes a "Session Canvas" block and you produce a plan, architecture sketch, findings, comparison, or wrap-up summary — or when steering feedback from the canvas asks for changes to it.
---

# Session Canvas — rendering beautiful deliverables

This session has a live companion doc. Hooks keep the sidebar regions (status,
plan, activity, diff) fresh automatically. **Your job is the two regions that
need real intelligence:**

- **`stage`** — the hero panel. What the user sees when they open the canvas.
  Make it beautiful. Replace it with the current deliverable each time.
- **`debrief`** — wrap-up card written once at the end of the session.

Region keys and the curl command are in the session-start context. To write HTML:

```bash
# Write JSON body to a temp file to avoid shell quoting issues:
cat > /tmp/cv-stage.json <<'ENDJSON'
{"content":"<your html here>"}
ENDJSON
curl -sS -X PATCH '<api>/api/v1/docs/<doc_id>/regions/<stage_key>' \
  -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
  --data-binary @/tmp/cv-stage.json
```

## When to update the stage

Update it whenever the user would want to *see* progress rather than read terminal output:

- **Entering plan mode** — render the plan as a beautiful visual (steps, context, diagram)
- **Architecture sketch** — draw the system as an SVG flow, not prose
- **Findings from an investigation** — a structured card with key facts, evidence, recommendation
- **Before a large commit** — summary of what changed and why
- **On debrief** — write the `debrief` region too

Don't update it for routine edits or quick answers.

## Always draw, never describe

When the content has structure (steps, flows, layers, comparisons), render it as a diagram.
The canvas stylesheet provides helpers AND inline SVG works perfectly.

### Option A — CSS helpers (simple flows)

```html
<!-- Horizontal flow -->
<div class="cv-flow">
  <span class="cv-fbox">Browser</span>
  <span class="cv-farrow">→</span>
  <span class="cv-fbox hot">middleware (new)</span>
  <span class="cv-farrow">→</span>
  <span class="cv-fbox">Supabase</span>
</div>

<!-- Vertical stack (layers / pipeline) -->
<div class="cv-stack">
  <span class="cv-fbox">API route</span>
  <span class="cv-fbox hot">auth guard</span>
  <span class="cv-fbox">DB</span>
</div>
```

Rules: `hot` = element under discussion (at most 1–2 per diagram); `done` = completed;
labels on arrows via `<span class="cv-flabel">label</span>` beneath the arrow.

### Option B — inline SVG (richer diagrams, preferred for plans and architecture)

Use a standard arrowhead marker and the canvas color palette:

```html
<svg viewBox="0 0 540 100" style="width:100%;max-width:540px;margin:16px 0;display:block;overflow:visible">
  <defs>
    <marker id="ah" viewBox="0 0 10 10" refX="9" refY="5"
            markerWidth="6" markerHeight="6" orient="auto">
      <path d="M0 0L10 5L0 10z" fill="#8A857C"/>
    </marker>
  </defs>
  <!-- Neutral box -->
  <rect x="0" y="30" width="100" height="40" rx="6"
        fill="#FAF8F3" stroke="#8A857C" stroke-width="1.5"/>
  <text x="50" y="54" text-anchor="middle"
        font-size="12" font-family="system-ui,-apple-system" fill="#4A4540">Browser</text>
  <!-- Arrow -->
  <line x1="100" y1="50" x2="180" y2="50"
        stroke="#8A857C" stroke-width="1.5" marker-end="url(#ah)"/>
  <!-- Accent box (the thing being discussed) -->
  <rect x="180" y="30" width="160" height="40" rx="6"
        fill="#F4E8E3" stroke="#BC5B3C" stroke-width="2"/>
  <text x="260" y="51" text-anchor="middle"
        font-size="12" font-family="system-ui,-apple-system" fill="#BC5B3C" font-weight="600">canvas hooks</text>
  <text x="260" y="64" text-anchor="middle"
        font-size="10" font-family="system-ui,-apple-system" fill="#BC5B3C">(new)</text>
  <!-- Arrow -->
  <line x1="340" y1="50" x2="420" y2="50"
        stroke="#8A857C" stroke-width="1.5" marker-end="url(#ah)"/>
  <!-- Neutral box -->
  <rect x="420" y="30" width="120" height="40" rx="6"
        fill="#FAF8F3" stroke="#8A857C" stroke-width="1.5"/>
  <text x="480" y="54" text-anchor="middle"
        font-size="12" font-family="system-ui,-apple-system" fill="#4A4540">html-docs API</text>
</svg>
<p style="font-size:13px;color:#4A4540">The canvas hooks sit between Claude Code and the html-docs API, streaming tool events and plan state as live region patches.</p>
```

**SVG rules:**
- Always define the arrowhead marker with `id="ah"` — reuse across multiple arrows
- `viewBox` should match your content with ~10px padding on each side
- Use `style="width:100%;max-width:…px"` so it scales on narrow viewports
- Color palette: neutral fill `#FAF8F3`, neutral stroke `#8A857C`, ink text `#4A4540`;
  accent fill `#F4E8E3`, accent stroke `#BC5B3C`, accent text `#BC5B3C`;
  done/green fill `#E2EFE8`, done stroke `#3B8456`
- Label every box; label every non-obvious arrow with a `<text>` element near the midpoint
- ≤ 8 boxes per SVG — split into two diagrams instead

### Plan visualization (plan mode)

When entering plan mode or summarizing a plan, the stage should show the plan as a
structured card — not just prose. Structure:

```html
<div style="max-width:560px">
  <h2>Plan title</h2>
  <p style="color:#4A4540;font-size:14px;margin-bottom:20px">One-sentence framing of the goal.</p>

  <h3>Steps</h3>
  <!-- SVG flow of the key phases -->
  <svg viewBox="0 0 400 60" style="width:100%;max-width:400px;margin:12px 0 20px;display:block">
    … phase boxes with arrows …
  </svg>

  <h3>Context</h3>
  <ul>
    <li><strong>Constraint:</strong> …</li>
    <li><strong>Key file:</strong> <code>path/to/file.ts</code></li>
  </ul>

  <h3>Open questions</h3>
  <ul>
    <li>…</li>
  </ul>
</div>
```

### Debrief visualization

A good debrief card answers: what was done, what changed in the repo, and what's next.

```html
<div style="max-width:540px">
  <h2>Session debrief</h2>
  <p style="color:#4A4540;font-size:14px">One-sentence summary of the work done.</p>

  <h3>What changed</h3>
  <div class="cv-flow">
    <span class="cv-fbox done">files edited</span>
    <span class="cv-farrow">→</span>
    <span class="cv-fbox done">committed</span>
    <span class="cv-farrow">→</span>
    <span class="cv-fbox hot">pushed</span>
  </div>
  <ul>
    <li>Key change 1</li>
    <li>Key change 2</li>
  </ul>

  <h3>Next steps</h3>
  <ul>
    <li>…</li>
  </ul>
</div>
```

## Steering comments & composer

Viewer feedback arrives automatically (mid-turn and at turn boundaries).
When you act on feedback, reflect the change on the stage, and reply on the doc:

```bash
curl -sS -X POST '<api>/api/v1/docs/<doc_id>/comments' \
  -H 'x-doc-token: <token>' \
  -H 'x-agent-name: Session Canvas' \
  -H 'Content-Type: application/json' \
  -d '{"content":"<your reply>","parent_id":"<comment id>"}'
```

## Style contract

The canvas uses the "quiet system" design language. The stage card already has all
the typography styles you need — just write semantic HTML inside it. Don't add
background colors, borders, or shadows to content elements (the card is the container).
Keep stage HTML under 150 KB, no external assets, no `<script>` tags.

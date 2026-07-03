---
name: canvas
description: Render deliverables into this session's live Session Canvas doc. Use when session context includes a "Session Canvas" block and you produce a plan, architecture sketch, findings, comparison, or wrap-up summary — or when steering feedback from the canvas asks for changes to it.
---

# Session Canvas — rendering deliverables

This session has a live companion doc (the "Session Canvas"). Hooks already keep
its status, plan, activity, and diff regions fresh — **do not touch those**. Your
job is the two regions hooks can't write intelligently:

- **`stage`** — the deliverable the session is producing right now
- **`debrief`** — the wrap-up summary when the work is done

The session-start context gives you `doc_id`, `token`, the API base, and the
region-key map. To write a region:

```bash
curl -sS -X PATCH '<api>/api/v1/docs/<doc_id>/regions/<region_key>' \
  -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
  -d '{"content":"<compact html>"}'
```

Tip: for HTML with quotes, write the JSON body to a temp file and use `--data-binary @file`.

## When to update the stage

Update `stage` when you produce something a viewer would want to *see* rather
than scroll terminal output for:

- An implementation plan (mirror it when entering/finishing plan mode)
- An architecture or flow sketch (styled HTML/CSS boxes, no images)
- Findings from an investigation, a comparison table, research results
- A summary of a large diff before committing

Don't update it for routine edits, quick answers, or mid-task noise. Replace the
whole region each time — it represents the *current* deliverable, not a log.

## When to write the debrief

When the task wraps up (before your final chat message), write `debrief`: what
changed and why, decisions taken, open questions, next steps. 3–8 short lines of
HTML. If you never write it, the Stop hook stamps a minimal auto-summary instead.

## Draw, don't describe

Whenever the stage content involves **structure** — a system, a flow, a
before/after, a decision, dependencies — render it as a diagram, not prose.
The template stylesheet ships helpers so a diagram costs three lines:

```html
<!-- horizontal flow -->
<div class="cv-flow">
  <span class="cv-fbox">Browser</span><span class="cv-farrow">→</span>
  <span class="cv-fbox hot">middleware (new)</span><span class="cv-farrow">→</span>
  <span class="cv-fbox">Supabase</span>
</div>
<!-- vertical stack (layers, pipelines) -->
<div class="cv-stack">
  <span class="cv-fbox">API route</span>
  <span class="cv-fbox hot">auth guard</span>
  <span class="cv-fbox">DB</span>
</div>
```

Rules: `hot` marks the element under discussion (the one accent — use it on at
most 1–2 boxes); label every arrow with a `<span class="cv-flabel">` beneath it
when the edge isn't obvious; ≤ 7 boxes per diagram (split into two diagrams
instead); prose goes under the diagram, not inside boxes. For anything richer
(matrices, timelines), hand-roll compact HTML/CSS in the same monochrome+accent
language — never ASCII art, never images.

## Style contract

The canvas is the "quiet system": flat paper background, ink text, ONE clay
accent (`#BC5B3C`), hairline rules, no shadows, radius ≤ 4px. The template's
stylesheet already defines helpers you should reuse:

- `<ul class="cv-plan"><li class="done|doing|todo">…</li></ul>` — checklists
- `<p class="cv-diff">` with `<span class="add">+N</span> <span class="del">−N</span>`
- Serif headings come free inside the stage (`.cv-stage h2/h3`)

Keep stage HTML self-contained (inline styles beyond the helpers), compact
(< 100 KB), with no external assets and no `<script>`. Escape user/code content.

## Steering comments & canvas chat

Viewer feedback arrives two ways, both automatic: mid-turn (injected as context
within ~15s via the activity hook) and at turn end (the Stop hook blocks with
the contents). Both resolve the comments as acknowledgment and mirror them into
the doc's Conversation section — the composer on the canvas is just a comment
under the hood. When you act on feedback, reflect the change on the canvas, and
if it needs an answer, reply on the doc:

```bash
curl -sS -X POST '<api>/api/v1/docs/<doc_id>/comments' \
  -H 'x-doc-token: <token>' -H 'x-agent-name: Session Canvas' \
  -H 'Content-Type: application/json' \
  -d '{"content":"<your reply>","parent_id":"<comment id>"}'
```

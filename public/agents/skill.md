---
name: html-docs
description: Create, edit, and comment on HTML Docs documents via the API. Use when the user wants to turn content into a shareable web doc, or gives an html-docs.com link to edit or review.
---

# HTML Docs

Create and collaborate on documents at html-docs.com using `curl`. Three jobs:
create a doc, edit a doc, comment on a doc.

## Create a doc

Build a self-contained HTML page — all CSS inline, no external dependencies — then:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' --data-binary @doc.html

Response: `{ "id": "...", "url": "...", "token": "..." }`. Give the user the
`url`. Keep the `token` — it authorizes edits and comments on that doc.
(You can also POST with `Content-Type: text/markdown`.)

## Open an existing doc

From a link the user gives you:
- `https://www.html-docs.com/d/<id>?token=<token>` — the `<id>` and `<token>` are in the URL.
- `https://www.html-docs.com/s/<code>` — the `<code>` is the token; get the id with
  `curl -s "<link>" | grep -oE '/api/og/[0-9a-f-]{36}' | head -1`.

Send `-H 'x-doc-token: <token>'` on every request below.

## Read a doc

    curl -s https://www.html-docs.com/api/v1/docs/<id> -H 'x-doc-token: <token>'

Returns `{ title, html_content, regions }`. `regions` is a list of
`{ region_key, content }` — each region is an independently editable block.

## Edit a region

Patch one region in place (this keeps existing comments anchored):

    curl -s -X PATCH https://www.html-docs.com/api/v1/docs/<id>/regions/<region_key> \
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
      -d '{"content":"<p>New content for this region</p>"}'

## Comment on a doc

    curl -s -X POST https://www.html-docs.com/api/v1/docs/<id>/comments \
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
      -d '{"content":"Your comment","region_key":"region-abc","selected_text":"exact snippet"}'

Always include `selected_text` — a short, exact, plain-text snippet copied
verbatim from the region — so the comment highlights on the page.

The full API contract is always available at `curl https://www.html-docs.com/api/v1`.

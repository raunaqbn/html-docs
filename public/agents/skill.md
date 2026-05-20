---
name: html-docs
description: Create, edit, and comment on HTML Docs documents via the API. Instantly host pages at /site/<slug>. Use when the user wants to turn content into a shareable web doc, host a live dashboard, or gives an html-docs.com link to edit or review.
---

# HTML Docs

Create and collaborate on documents at html-docs.com. Five jobs:
create a doc, publish & host a page, edit a doc, comment on a doc.

## Quick start — CLI

The fastest way to publish. No account needed:

    npx html-docs publish page.html --slug my-dashboard
    # → https://www.html-docs.com/site/my-dashboard

Update an existing page:

    npx html-docs update <id> page.html --token <token>

Authenticate for permanent pages:

    npx html-docs auth

## Create a doc (API)

Build a self-contained HTML page — all CSS inline, no external dependencies — then:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' --data-binary @doc.html

Response: `{ "id": "...", "url": "...", "token": "..." }`. Give the user the
`url`. Keep the `token` — it authorizes edits and comments on that doc.
(You can also POST with `Content-Type: text/markdown`.)

## Publish & host (API)

One POST can also give you a live hosted page — raw HTML, no editor chrome:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' \
      -H 'X-Slug: my-dashboard' \
      --data-binary @page.html

The page is instantly live at `https://www.html-docs.com/site/my-dashboard`.
Omit `X-Slug` to get a random slug. The response includes the `slug` and
hosted URL.

Update a published page:

    curl -sS -X PUT https://www.html-docs.com/api/v1/docs/<id> \
      -H 'Content-Type: text/html' \
      -H 'x-doc-token: <token>' \
      --data-binary @updated.html

Returns `{ id, url, siteUrl, slug }`. The hosted page at `/site/<slug>`
updates automatically.

**Forward proxy** — hosted pages that need external API data (stock prices,
weather, etc.) can route through the CORS proxy:

    GET https://www.html-docs.com/api/proxy?url=<encoded-target-url>

GET-only. 100 req/min rate limit, 10 MB max response, 10 s timeout. Use it
in your hosted page's JS to fetch any external API without CORS issues.

Use cases: live dashboards, marketing landing pages, interactive web apps,
utility tools — all from a single POST.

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

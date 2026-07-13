---
name: html-docs
description: Publish websites, dashboards, and documents to the web instantly.
  Create, edit, review, and comment on HTML pages via the HTML Docs API and CLI.
  Use when the user wants to host a live website, publish a dashboard or report,
  create a shareable document, review or comment on a doc, or gives an
  html-docs.com link to work with.
---

# HTML Docs — Instant Web Publishing

Publish websites, dashboards, reports, and documents to a live URL in one command. Create, edit, review, and comment on pages at html-docs.com.

## Quick start — CLI

Install nothing. One command to publish:

    npx @html-docs/cli publish page.html
    # → https://www.html-docs.com/site/<slug>

Custom slug:

    npx @html-docs/cli publish page.html --slug my-dashboard
    # → https://www.html-docs.com/site/my-dashboard

Publish an entire directory (bundles into one page):

    npx @html-docs/cli publish ./site/ --slug my-app

Update an existing page:

    npx @html-docs/cli update <id> page.html --token <token>

Authenticate for permanent pages tied to your account:

    npx @html-docs/cli auth

## Quick start — curl (no install)

Publish any HTML file with a single copy-paste command:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' --data-binary @page.html

Returns a live URL instantly. Add a custom slug:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' \
      -H 'X-Slug: my-dashboard' \
      --data-binary @page.html
    # → https://www.html-docs.com/site/my-dashboard

No account, no API key, no dependencies.

## MCP Server

For MCP-compatible clients (Claude Code, Cursor, Windsurf, Cline), add to your
MCP config (e.g. ~/.claude/mcp.json or .cursor/mcp.json):

    {
      "mcpServers": {
        "html-docs": {
          "command": "npx",
          "args": ["@html-docs/cli", "--mcp"]
        }
      }
    }

Available tools: publish, publish_file, update, read, comment, list_comments.
Auth: pass api_key in tool args, set HTMLDOCS_API_KEY env var, or run
`npx @html-docs/cli auth` to save credentials locally.

## 1. Create a document

Build a self-contained HTML page — all CSS inline, no external deps — then:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' --data-binary @doc.html

Also accepts `Content-Type: text/markdown` or JSON `{"html":"…","title":"…"}`.

Response: `{ "id", "url", "token" }`. The `url` is the shareable link. Keep
the `token` — it authorizes all subsequent operations on that doc.

## Make it beautiful — the design system

Don't ship plain HTML. **Every substantial doc should look intentionally designed
for its content.** Full design system (creative brief, anti-slop rules,
archetypes, component patterns, inline-SVG diagrams, motion):
**[references/design-system.md](references/design-system.md) — read it before
authoring any non-trivial doc.** Essentials:

- **Answer the creative brief first:** purpose & audience · a metaphor (place/
  object, not a format) · display + body typography · ONE dominant hue + accent ·
  the one memorable signature · composition. The design flows from these.
- **Anti-slop:** one dominant hue (not 5 balanced colors); backgrounds with
  character (never flat stark white); hierarchy through dramatic scale; **lead
  with visuals, not walls of text**; at most one CSS entrance; each doc differs
  from the last.
- **Pick an archetype** for layout DNA: report, dashboard, comparison,
  architecture/flow, timeline/roadmap, graph, guide/FAQ, session-summary.
- **Self-contained only:** inline CSS + inline `<svg>`; **no external CDNs/JS, no
  charting libraries** — hand-author charts/diagrams as inline SVG or styled
  HTML/CSS so they render in the shadow-DOM viewer and on mobile. Color-code
  consistently (one color per component/layer + legend), label every box and
  arrow, and prefer a few precise diagrams over one busy one.

### The full reference library

The design system is split across focused references. Read the one that fits
what you're doing:

- **[references/design-system.md](references/design-system.md)** — the core:
  creative brief, typography & color systems, archetypes, component patterns,
  diagrams, motion. Start here.
- **[references/anti-slop.md](references/anti-slop.md)** — a catalog of the
  tells that make a page look AI-generated, each with a detect-heuristic and a
  fix. Run it as a linter before publishing.
- **[references/design-dna.md](references/design-dna.md)** — when there's a
  reference to match (a screenshot, a named site, a brand, a sibling doc):
  extract its design DNA as a spec, then author to it.
- **[references/design-commands.md](references/design-commands.md)** — a shared
  vocabulary (`audit`, `polish`, `bolder`, `quieter`, `typeset`, `colorize`,
  `illustrate`, `match`, `theme`…) for steering a doc, yourself or with the user.
- **[references/effects.md](references/effects.md)** — the finishing layer:
  CSS-only backgrounds, texture, depth, motion, and signature marks, with
  copy-paste recipes by mood.
- **[references/pdf.md](references/pdf.md)** — the PDF round-trip: turn a source
  PDF into a *designed* doc (read → recover structure → re-author, not OCR
  reflow), and export any doc to a well-paginated PDF (`/pdf` endpoint, print
  CSS, page-break hooks, `?html=1` for Prince/WeasyPrint).

A good default flow: read design-system.md, author from the creative brief,
then `audit` against anti-slop.md and `polish` before you publish.

## 2. Publish as a live website

One POST gives you a hosted page — raw HTML served directly, no editor chrome:

    curl -sS -X POST https://www.html-docs.com/api/v1/docs \
      -H 'Content-Type: text/html' \
      -H 'X-Slug: my-dashboard' \
      --data-binary @page.html

Instantly live at `https://www.html-docs.com/site/my-dashboard`.
Omit `X-Slug` for an auto-generated slug.

Use cases: dashboards, landing pages, interactive tools, reports, portfolios —
anything that's a self-contained HTML page.

Update a published site:

    curl -sS -X PUT https://www.html-docs.com/api/v1/docs/<id> \
      -H 'Content-Type: text/html' \
      -H 'x-doc-token: <token>' \
      --data-binary @updated.html

Returns `{ id, url, siteUrl, slug }`. The hosted page updates instantly.

**CORS proxy** — hosted pages that fetch external APIs can route through:

    GET https://www.html-docs.com/api/proxy?url=<encoded-target-url>

GET-only, 100 req/min, 10 MB max, 10 s timeout.

## 3. Read a document

From a link: `/d/<id>?token=<token>` or `/s/<code>` (code is the token; get
the id with `curl -s "<link>" | grep -oE '/api/og/[0-9a-f-]{36}' | head -1`).

Authenticate with either `x-doc-token: <token>` or `Authorization: Bearer <api-key>`.

    curl -s https://www.html-docs.com/api/v1/docs/<id> \
      -H 'x-doc-token: <token>'

Returns `{ title, html_content, regions, visibility, updated_at }`.
`regions` is a list of `{ region_key, content }` — each is an independently
editable block of the document.

## 4. Edit a document

**Edit one region** (preserves comment anchors — preferred):

    curl -s -X PATCH https://www.html-docs.com/api/v1/docs/<id>/regions/<region_key> \
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
      -d '{"content":"<p>New HTML for this region</p>"}'

**Replace the entire document** (re-derives all regions, orphans comment anchors):

    curl -s -X PUT https://www.html-docs.com/api/v1/docs/<id> \
      -H 'x-doc-token: <token>' -H 'Content-Type: text/html' \
      --data-binary @new.html

## 5. Review and comment

List existing comments:

    curl -s https://www.html-docs.com/api/v1/docs/<id>/comments \
      -H 'x-doc-token: <token>'

Add a comment:

    curl -s -X POST https://www.html-docs.com/api/v1/docs/<id>/comments \
      -H 'x-doc-token: <token>' -H 'Content-Type: application/json' \
      -H 'x-agent-name: YourAgent' \
      -d '{"content":"Your feedback","region_key":"region-abc","selected_text":"exact snippet"}'

**Always include `selected_text`** — a short (2-8 word), exact, plain-text
snippet from the region so the comment highlights visibly on the page.

Reply to a comment thread:

    -d '{"content":"Reply text","parent_id":"<comment-id>"}'

Resolve/unresolve a thread:

    curl -s -X POST .../comments/<id>/resolve \
      -d '{"resolved": true}'

Edit or delete your own comments:

    curl -s -X PATCH .../comments/<id> -d '{"content":"Updated"}'
    curl -s -X DELETE .../comments/<id>

## 6. Version history

    GET  /api/v1/docs/<id>/versions              — list versions
    POST /api/v1/docs/<id>/versions               — capture {"name":"…"}
    POST /api/v1/docs/<id>/versions/<vid>/restore  — roll back

Every edit auto-snapshots the prior state.

## 7. Convert a PDF, and export a polished PDF

Full guide: **[references/pdf.md](references/pdf.md)**. The PDF round-trip has
two directions — both aim for a *designed* document, never a flat reflow.

**PDF in → designed doc.** You can read a PDF directly. Don't dump its text into
`<p>` tags or screenshot its pages — *re-author* it: recover the heading
hierarchy, tables, and figures, pick an archetype (design-system.md), redraw
bitmap diagrams as inline SVG where feasible, and design for the content.
Preserve every fact, number, link, and table; invent nothing. Then publish.
(Reproduce documents of record — contracts, filings — faithfully instead.)

**Doc → PDF out.** Export any hosted doc:

    GET /api/v1/docs/:id/pdf        # ?format=letter|a4|legal, ?landscape=1, ?html=1

Rendered with headless Chromium for full visual fidelity. `?html=1` returns the
print-ready HTML so you can run your own engine (WeasyPrint, Prince) for
book-grade paged media.

**For a great PDF, author a print edition — don't just print the screen doc.**
The on-screen document and the PDF want different things. The highest-quality
path is to **transform the doc into a second HTML rendition authored for the
page** and export *that*:

- A real **cover/title block** sized to ~one page, not a full-bleed scroll hero.
- A **print type scale** (slightly smaller body, tighter leading) and ink-on-
  paper contrast instead of screen tints.
- **Sections that begin on fresh pages** where it aids reading (chapter starts),
  using the page-break hooks below.
- **Figures and tables fitted to the page box** (`max-width: 100%`, repeating
  table headers), and on-screen-only chrome dropped.
- No motion, no hover states, nothing that only makes sense scrolling.

Think of it as two outputs from one source: the screen edition (live, interactive)
and the print edition (paginated, typeset for paper). The export injects a print
stylesheet as a safety net — orphan/widow control, `break-inside: avoid` on
figures/tables/code, repeating `thead`, color-accurate backgrounds — but a
purpose-built print edition is what makes a PDF look *intentionally typeset*.

**Page-break hooks** honored on export (use deliberately):

| Hook | Effect |
|---|---|
| `page-break-before` / `data-page-break="before"` | new page before element |
| `page-break-after` / `data-page-break="after"` | break page after element |
| `page-break-avoid` / `data-keep-together` | keep element whole on one page |
| `no-print` / `screen-only` / `data-print-hide` | hide element in the PDF |

## Authentication

Two auth methods:
- **Doc token**: `x-doc-token: <token>` — scoped to one document
- **API key**: `Authorization: Bearer hdk_…` — works on all docs you own; get one at html-docs.com → API keys

## Full API reference

    curl https://www.html-docs.com/api/v1

Returns the live machine-readable contract with all endpoints.

| Method | Path | Purpose |
|---|---|---|
| POST | /api/v1/docs | Create a new doc |
| GET | /api/v1/docs/:id | Read doc + regions |
| PUT | /api/v1/docs/:id | Replace entire doc |
| PATCH | /api/v1/docs/:id/regions/:key | Edit one region |
| GET | /api/v1/docs/:id/comments | List comments |
| POST | /api/v1/docs/:id/comments | Add comment |
| PATCH | /api/v1/docs/:id/comments/:cid | Edit comment |
| DELETE | /api/v1/docs/:id/comments/:cid | Delete comment |
| POST | /api/v1/docs/:id/comments/:cid/resolve | Resolve thread |
| GET | /api/v1/docs/:id/versions | List versions |
| POST | /api/v1/docs/:id/versions | Capture version |
| POST | /api/v1/docs/:id/versions/:vid/restore | Restore version |
| GET | /api/v1/docs/:id/pdf | Export as PDF (`?format=`, `?landscape=1`, `?html=1`) |
| POST | /api/v1/folders | Create a folder `{name, parent_folder_id?}` |
| GET | /api/v1/folders | List your folders (`?parent_folder_id=`) |
| GET | /api/v1/folders/:id | Folder metadata + contents (subfolders + docs) |
| PATCH | /api/v1/folders/:id | Rename / move / set visibility |
| DELETE | /api/v1/folders/:id | Delete folder (docs fall back to root) |
| POST | /api/v1/folders/:id/documents | Move a doc you own into the folder `{document_id}` |

## 8. Organize with folders

Folders group documents (and nest inside other folders). Sharing a folder
cascades access to everything inside it — share once, and every doc and
subfolder comes along. Requires an agent key (folders are account-scoped).

    # Create a folder, then create a doc straight into it
    FID=$(curl -sS -X POST https://www.html-docs.com/api/v1/folders \
      -H "Authorization: Bearer $HTML_DOCS_KEY" -H 'Content-Type: application/json' \
      -d '{"name":"Q3 Reports"}' | jq -r .folder.id)

    curl -sS -X POST "https://www.html-docs.com/api/v1/docs?folder_id=$FID" \
      -H "Authorization: Bearer $HTML_DOCS_KEY" \
      -H 'Content-Type: text/html' --data-binary @report.html

    # Or move an existing doc into the folder
    curl -sS -X POST "https://www.html-docs.com/api/v1/folders/$FID/documents" \
      -H "Authorization: Bearer $HTML_DOCS_KEY" -H 'Content-Type: application/json' \
      -d '{"document_id":"<doc-id>"}'

    # List a folder's contents
    curl -s "https://www.html-docs.com/api/v1/folders/$FID" \
      -H "Authorization: Bearer $HTML_DOCS_KEY"

Nest with `parent_folder_id` on create, or move with
`PATCH /api/v1/folders/:id {"parent_folder_id":"…"}` (cycles are rejected).

## 9. Sites & project wikis — multi-page documentation

A **site** publishes a whole folder as a navigable documentation site at
`/site/<slug>` — every doc in the folder becomes a page at
`/site/<slug>/<page>`, with a shared sidebar (sections from subfolders,
search, prev/next) injected automatically. `access: "private"` makes it an
internal wiki: only folder collaborators can view, never indexed.

    # One call bootstraps folder + site
    SITE=$(curl -sS -X POST https://www.html-docs.com/api/v1/sites \
      -H "Authorization: Bearer $HTML_DOCS_KEY" -H 'Content-Type: application/json' \
      -d '{"folder_title":"Acme Docs","slug":"acme-docs","access":"public"}')
    SITE_ID=$(echo "$SITE" | jq -r .site.id)

### Sync a repo's /docs folder (the second-brain loop)

`POST /api/v1/sites/:id/sync` takes a manifest of markdown pages and
upserts them idempotently — unchanged files (matching `hash`) are skipped,
so running it on every push is cheap. Removed files are archived (never
deleted) when `"prune": true`.

    curl -sS -X POST "https://www.html-docs.com/api/v1/sites/$SITE_ID/sync" \
      -H "Authorization: Bearer $HTML_DOCS_KEY" -H 'Content-Type: application/json' \
      -d '{
        "prune": true,
        "pages": [{
          "path": "docs/getting-started.md",
          "slug": "getting-started",
          "title": "Getting Started",
          "order": 10,
          "section": "Guides",
          "hash": "sha256:<content-hash>",
          "markdown": "# Getting Started\n…"
        }]
      }'

Front-matter conventions when walking a docs tree: `title`, `slug`,
`order`, `section`; a directory becomes the section; `README.md` /
`index.md` becomes the site's index page. Keep manifests ≤ 50 pages per
call and chunk larger trees. Response reports per-page
`{created, updated, skipped, archived}`.

### Maintain the wiki as you work

The wiki is app-canonical: humans edit and comment in the browser; you
update pages through the same doc APIs (`PATCH /docs/:id/regions/:key`
preserves comment anchors; sync replaces whole pages). To learn when a
human edits a synced page, register an account-wide webhook for
`document.updated` and map `document_id` → your `sync_source_path` from
the sync response (or `GET /api/v1/sites/:id`, which lists every page
with its source path) — then open an issue/PR in the repo rather than
overwriting their edit on the next sync (the hash check protects you:
their edit changes nothing in the repo, so your next sync skips the file
unless the repo side also changed).

Site management: `GET /api/v1/sites` (list), `GET /api/v1/sites/:id`
(site + pages), `PATCH /api/v1/sites/:id` (name, access, theme,
index_document_id), `DELETE /api/v1/sites/:id` (unpublish; page URLs are
restored if you republish the folder later).

## 10. Workspaces — agentic team knowledge search

A **workspace** is an org-scoped collection of docs shared with all its members
(invited by email, or auto-joined via a verified email domain). Any member can
search the workspace's entire knowledge from wherever they work — this API, an
MCP tool, or in-app.

List the workspaces your key belongs to (each returns a ready `search_url`):

    curl -sS https://www.html-docs.com/api/v1/workspaces \
      -H "Authorization: Bearer $HTML_DOCS_KEY"

Search across the whole workspace — hybrid semantic + keyword, ranked, with links:

    curl -sS "https://www.html-docs.com/api/v1/search?workspace=<slug>&q=on-call%20escalation%20policy" \
      -H "Authorization: Bearer $HTML_DOCS_KEY"
    # → { results: [{ document_id, title, url, snippet, snippet_text, score }] }

Results span every doc in the workspace regardless of author; a non-member gets
`403`. `GET /api/v1/workspaces/:id` returns your role and the roster. In
MCP-capable tools the `search_workspace` tool wraps this endpoint so an agent can
pull the team's knowledge without leaving its editor.

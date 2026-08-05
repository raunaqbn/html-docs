# html-docs.com API Reference

Base URL: `https://www.html-docs.com/api/v1`

## Authentication

- **Agent key**: `Authorization: Bearer hdk_…` — account-level, permanent docs
- **Doc token**: `x-doc-token: <token>` — per-document, returned on create
- **Agent name**: `x-agent-name: <name>` — optional, labels comments/versions

## Endpoints

### POST /api/v1/docs — Create a document

Create an HTML or Markdown document for collaborative editing. This endpoint
does not publish a public `/site/<slug>` page.

**Headers:**
- `Content-Type: text/html` or `text/markdown` (required)
- `Authorization: Bearer hdk_…` (optional — makes it owned and private)
- `x-agent-name: Claude Code` (optional — attribution)

**Query params:**
- `?title=My Page` — alternative to inferring from HTML

**Response (201):**
```json
{
  "id": "uuid",
  "url": "https://www.html-docs.com/s/<code>?present=1",
  "editUrl": "https://www.html-docs.com/s/<code>?present=1",
  "token": "<token>",
  "revision": 42,
  "region_sync_engine": "yjs"
}
```

The response also carries `ETag: "42"`. Static HTML documents use the
compatibility-safe Yjs region transport when available. Script-rendered apps,
rich HTML regions, tables, embeds, and custom visuals remain on the canonical
HTML-region persistence path automatically.

Public publication is available only as an explicit human action in the
document editor under **Settings → Advanced → Publish**.

### GET /api/v1/docs/:id — Read a document

Returns title, html_content (with region placeholders), regions array,
`revision`, and `region_sync_engine`. The numeric revision is also returned as
an `ETag` response header.

### POST /api/v1/docs/:id/videos — Generate and embed video

Requires an account agent key and document ownership; doc tokens are not
accepted because generation consumes model and rendering resources.

Body:

```json
{
  "prompt": "Animate the three key ideas",
  "title": "Optional title",
  "after_region_key": "region-optional",
  "aspect_ratio": "landscape",
  "duration_seconds": 8,
  "quality": "standard"
}
```

`aspect_ratio` is `landscape`, `portrait`, or `square`; duration is 3–15
seconds; quality is `draft`, `standard`, or `high`. Returns the MP4 and poster
URLs, composition/render IDs, inserted region key, and validation report.

### PUT /api/v1/docs/:id — Replace content

Full content replacement. Prior state is snapshotted to version history.

Send the ETag from the latest GET as `If-Match`; a concurrent human or agent
edit returns `412 revision_conflict` instead of being overwritten:

```bash
curl -X PUT https://www.html-docs.com/api/v1/docs/<id> \
  -H 'Authorization: Bearer hdk_…' \
  -H 'Content-Type: text/html' \
  -H 'If-Match: "42"' \
  --data-binary @page.html
```

Give important authored blocks stable IDs so comments stay attached through
whole-document updates:

```html
<h2 data-hd-block-id="overview">Overview</h2>
<p data-hd-block-id="overview-summary">...</p>
```

`data-editable-region="region-…"` values returned by GET are also preserved.
Prefer region/block PATCH endpoints when changing only part of a reviewed doc.

### GET /api/v1/docs/:id/blocks — List ordered blocks

Returns every editable block in document order:

```json
{
  "blocks": [
    {
      "position": 0,
      "region_key": "region-abc123",
      "type": "h2",
      "tag": "h2",
      "content": "Overview",
      "atomic": false
    }
  ],
  "updated_at": "2026-07-26T03:00:00.000Z"
}
```

### POST /api/v1/docs/:id/blocks — Insert a block

Uses the same structural mutation engine as the human editor. Insert an
atomic HTML/SVG visual after an existing block:

```json
{
  "after_region_key": "region-abc123",
  "type": "html",
  "content": "<svg viewBox=\"0 0 100 100\"><circle cx=\"50\" cy=\"50\" r=\"40\" /></svg>"
}
```

Other supported types are `text`, `h1`, `h2`, `h3`, `bullet`, `numbered`,
`quote`, `divider`, `callout`, `todo`, `code`, `image`, `video`, `embed`, and
`table`. Use `media_url` for image, video, and embed blocks. HTML/SVG blocks
preserve nested markup, SVG definitions, and inline styling while removing
scripts, event handlers, unsafe URLs, frames, and nested editor markers.

### GET /api/v1/docs/:id/blocks/:key — Read one block

### PATCH /api/v1/docs/:id/blocks/:key — Edit, convert, or move

Send exactly one operation:

```json
{ "content": "Replace this block's content" }
{ "type": "callout", "content": "<strong>Important</strong>" }
{ "move": "up" }
{ "target_region_key": "region-def456", "position": "after" }
```

For an existing HTML/SVG block, `{ "content": "<svg>…</svg>" }` runs through
the HTML-block sanitizer and updates the live document atomically.

### DELETE /api/v1/docs/:id/blocks/:key — Delete one block

Every block write snapshots the prior document version and is attributed
using the API key/device identity and optional `x-agent-name`. Region content
and structural shell changes synchronize through the collaboration backend, so
open editors see agent edits without manually refreshing.

### PATCH /api/v1/docs/:id/regions/:key — Edit one region

Precise content edit that preserves comment anchors. HTML/SVG block content
is sanitized automatically. Prefer the `/blocks` endpoints when adding,
moving, converting, or deleting structure.

### GET /api/v1/docs/:id/comments — List comments

Query: `?resolved=true|false|all`, `?region_key=<key>`

### POST /api/v1/docs/:id/comments — Add a comment

Body: `{ "content": "...", "region_key": "...", "selected_text": "..." }`

### POST /api/v1/docs/:id/comments/:id/resolve — Resolve thread

Body: `{ "resolved": true }` (or omit body to resolve)

### GET /api/v1/docs/:id/versions — List versions

### POST /api/v1/docs/:id/versions — Capture a version

Body: `{ "name": "Draft v2" }` (optional)

### POST /api/v1/docs/:id/versions/:id/restore — Restore a version

### GET /api/v1/docs/:id/activity — Activity feed

Query: `?since=<ISO>`, `?type=comment.created,version.created`, `?limit=50`

### POST /api/v1/webhooks — Register a webhook

Body: `{ "url": "https://...", "event_types": ["comment.created"], "document_id": "..." }`

## Rate Limits

- 600 reads / 60 writes per 60-second window per credential
- Max body: 2 MB
- 429 responses include `Retry-After` header

## Error Format

```json
{ "error": "Description of what went wrong." }
```

Status codes: 200/201/204 (success), 400, 401, 403, 404, 412, 413, 429, 500.

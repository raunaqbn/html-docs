/**
 * The v1 API contract, served as JSON from both `GET /api/v1` and
 * `GET /api/v1/docs` so neither a human nor an agent hits a 404 at the
 * natural entry point.
 */

export const USAGE = {
  service: 'HTML Docs Collaboration API',
  version: 'v1',
  base_url: '/api/v1',
  discovery_url: '/api/v1/help',
  description:
    'HTML Docs collaboration API — lets agents create, read, edit, comment ' +
    'on, and version documents alongside human collaborators.',
  document_handoff: {
    default: 'Return the exact url (editUrl alias) from document creation or GET /docs/:id. This opens the document editor; do not add present=1.',
    collaboration: 'Keep the designed HTML, edits, and comments in one HTML Docs document. Do not substitute a separate Google Doc unless requested.',
    published_views: 'siteUrl and /site/ or /p/ links are published views, not the editor. Public slug lookups describe published pages; use an authenticated GET /docs/:id to recover the document URL.',
    access: 'A document URL does not grant access. Report an invitation or permission change only after its operation succeeds; otherwise provide the owner sharing controls at /documents/{id}?share=1. Never invent a /s/ code.',
  },
  auth: {
    'agent-key':
      'Account-level key. Send as `Authorization: Bearer hdk_…` (or the ' +
      '`x-api-key` header). Acts on every doc the key owner owns or ' +
      'collaborates on. Mint keys at /settings/api-keys.',
    'doc-token':
      'Per-doc share token. Send as the `x-doc-token` header or `?token=` ' +
      'query param. POST /api/v1/docs returns one. Writes to a human-owned ' +
      'doc also require the owner to have enabled link editing.',
    'agent-name':
      'Optional `x-agent-name` header — names the agent on comments and ' +
      'versions it creates (e.g. "Claude Code"). Defaults to the key name.',
  },
  endpoints: {
    'GET    /api/v1/docs/:id/sharing':
      'Read visibility, share_can_edit, share_url, url, and workspace_policy. Requires an account credential with sharing-manager permission (owner or authorized admin); doc tokens cannot manage sharing.',
    'PATCH  /api/v1/docs/:id/sharing':
      'Set link sharing: JSON { visibility: "private" | "unlisted" | "public", share_can_edit?: boolean }. ' +
      'Link editing defaults to false and is always disabled for private docs. Returns the current sharing settings and URL. ' +
      'Same permissions as GET; OAuth requires documents:write. Workspace policies apply. Does not publish a website or add to a public feed.',
    'POST   /api/v1/docs':
      'Create a collaborative doc from HTML/markdown. Returns { id, url, editUrl, token }. ' +
      '`url` and `editUrl` open the document editor with its editing/commenting UI, never presentation mode or a published page. Return this exact URL to the user. Permissions still apply. ' +
      'No auth = anonymous and unlisted. Agent key = private and owned. ' +
      'Inline scripts are preserved for interactive content (dashboards, charts, SPAs).',
    'GET    /api/v1/docs/:id': 'Read a doc: url, editUrl, title, editor_engine, html_content, regions, metadata. Use this to recover the actual document link; never invent a short /s/ code.',
    'GET    /api/v1/docs/:id/editor':
      'Read the live semantic editor state for either engine. Region docs return ordered blocks; ' +
      'structured docs return Tiptap JSON, theme, and node_checks for conflict-safe commands.',
    'POST   /api/v1/docs/:id/editor/commands':
      'Apply 1–50 precise, realtime, versioned editor commands. Region docs support set_marks, ' +
      'replace_text, and set_block_type with region-relative offsets and expectedText. Structured ' +
      'docs support replace_text, insert/delete/move nodes, set_node_type, set_marks, ' +
      'set_node_attributes, and set_document_theme; round-trip node_checks as target_checks.',
    'PUT    /api/v1/docs/:id': 'Replace a doc wholesale (PATCH is an alias). Returns url and editUrl for the editor; siteUrl, when present, is a separate published view.',
    'GET    /api/v1/docs/:id/blocks':
      'List editable blocks in document order with region_key, type, tag, content, and atomic.',
    'POST   /api/v1/docs/:id/blocks':
      'Insert a block through the human editor mutation engine. JSON: ' +
      "{ after_region_key, type: 'text'|'h1'|'h2'|'h3'|'bullet'|'numbered'|" +
      "'quote'|'divider'|'callout'|'todo'|'code'|'image'|'video'|'embed'|'table'|'html', " +
      'content?, media_url? }. HTML/SVG content is sanitized and remains an atomic source-editable block.',
    'GET    /api/v1/docs/:id/blocks/:regionKey': 'Read one typed block.',
    'PATCH  /api/v1/docs/:id/blocks/:regionKey':
      'Edit content, convert type, or move a block. JSON: { content }, { type, content?, media_url? }, ' +
      "{ move: 'up'|'down' }, or { target_region_key, position: 'before'|'after' }.",
    'DELETE /api/v1/docs/:id/blocks/:regionKey': 'Delete one block.',
    'PATCH  /api/v1/docs/:id/regions/:regionKey':
      'Edit one region in place — preserves comment anchors. HTML/SVG block content is sanitized.',
    'GET    /api/v1/docs/:id/comments': 'List comment threads (?resolved=, ?region_key=).',
    'POST   /api/v1/docs/:id/comments':
      'Add a comment (root, region-, structured-node-, or exact text-anchored; or a reply). ' +
      'Structured anchors accept structured_node_id plus node-relative from/to.',
    'PATCH  /api/v1/docs/:id/comments/:commentId': 'Edit an agent-authored comment.',
    'DELETE /api/v1/docs/:id/comments/:commentId': 'Delete an agent-authored comment.',
    'POST   /api/v1/docs/:id/comments/:commentId/resolve': 'Resolve/unresolve a thread.',
    'GET    /api/v1/docs/:id/versions': 'List version history.',
    'POST   /api/v1/docs/:id/versions': 'Capture a (optionally named) version.',
    'POST   /api/v1/docs/:id/versions/:versionId/restore': 'Restore a previous version.',
    'GET    /api/v1/docs/:id/activity':
      'Recent activity (comments, versions, edits). ?since=, ?type=, ?limit=.',
    'GET    /api/v1/docs/:id/pdf':
      'Export as PDF. Returns application/pdf bytes rendered with headless Chromium — ' +
      'full visual fidelity (fonts, colors, layouts, backgrounds). ' +
      'Options: ?format=letter|a4|legal, ?landscape=1, ?edition=print (re-typeset ' +
      'as a paginated print edition before rendering), ?html=1 (return print-ready ' +
      'HTML instead of PDF bytes for agents that want to run their own converter).',
    'POST   /api/v1/docs/:id/videos':
      'Register a composition rendered locally by Codex or Claude and receive one-use ' +
      'Supabase upload tokens. Requires an account API key and document ownership. ' +
      'JSON: { prompt, composition, project_id?, title?, after_region_key?, replace_region_key?, quality?, provider?, model? }. ' +
      'project_id completes a persistent production project created in the editor.',
    'POST   /api/v1/docs/:id/videos/:compositionId/complete':
      'Verify the locally uploaded MP4/poster and insert the video block. ' +
      'JSON: { render_id, frame_count?, file_size_bytes? }.',
    'GET    /api/v1/videos':
      'List standalone, document-linked, and lesson-linked logical videos owned by the account key.',
    'POST   /api/v1/videos':
      'Register a locally rendered standalone composition and receive one-use upload tokens. ' +
      'JSON: { prompt, composition, project_id?, title?, quality?, provider?, model? }.',
    'GET    /api/v1/videos/:id':
      'Read an owned logical video, its latest immutable render, and stable Player/Studio URLs.',
    'POST   /api/v1/videos/:id/complete':
      'Verify a standalone MP4/poster upload and activate its stable share URL. ' +
      'JSON: { render_id, frame_count?, file_size_bytes? }.',
    'GET    /api/v1/courses': 'List private previews and published courses owned by the account key.',
    'POST   /api/v1/courses':
      'Create a private course preview/version from CourseProject v1. ' +
      'JSON: { project, publish_manifest?, source_manifest?, evidence_manifest? }. Never publishes automatically.',
    'GET    /api/v1/courses/:id': 'Pull the editable course project, lessons, and source snapshots.',
    'POST   /api/v1/courses/:id/uploads': 'Prepare signed uploads for private versioned course-project files.',
    'PUT    /api/v1/courses/:id/uploads': 'Verify and register completed private course-project uploads.',
    'POST   /api/v1/courses/:id/materialize':
      'Create/update the private HTML Docs folder, rich lesson documents, and private folder site from the uploaded course version.',
    'POST   /api/v1/courses/:id/publish':
      "Explicitly publish, unlist, or return a course to preview. JSON: { visibility: 'private'|'unlisted'|'public' }.",
    'GET    /api/v1/videos/:id/versions': 'List immutable project versions for one logical video.',
    'POST   /api/v1/videos/:id/versions':
      'Push a validated project version. JSON: { project_bundle, composition, audio_manifest?, caption_manifest?, quality_report?, source_provenance? }.',
    'POST   /api/v1/videos/:id/versions/:versionId/rollback': 'Activate an earlier immutable video-project version.',
    'GET    /api/v1/videos/:id/studio/context': 'Read Guided Studio selection context plus the current composition.',
    'PUT    /api/v1/videos/:id/studio/context': 'Write stable element, scene, and time selection context.',
    'GET    /api/v1/videos/:id/studio/draft':
      'Read the mutable Guided Studio patch layered on the current immutable project version.',
    'PUT    /api/v1/videos/:id/studio/draft':
      'Merge narration, caption, voice-profile, timing, or structured inspector changes into the Studio draft.',
    'GET    /api/v1/videos/:id/studio/requests': 'List queued agent-directed edits.',
    'POST   /api/v1/videos/:id/studio/requests': 'Queue a source-level edit: { instruction, selection_context? }.',
    'GET    /api/v1/videos/:id/studio/overrides': 'List structured direct-manipulation overrides.',
    'POST   /api/v1/videos/:id/studio/overrides':
      'Save a stable element override: { scene_id, element_id, properties }.',
    'POST   /api/v1/docs/:id/webhooks': 'Subscribe a callback URL to this doc (doc token ok).',
    'GET    /api/v1/docs/:id/webhooks': "List this document's webhooks.",
    'DELETE /api/v1/docs/:id/webhooks/:webhookId': 'Revoke a per-doc webhook.',
    'POST   /api/v1/webhooks':
      'Register a webhook (agent key). Omit document_id to watch every doc you own.',
    'GET    /api/v1/webhooks': 'List your webhooks.',
    'DELETE /api/v1/webhooks/:webhookId': 'Revoke a webhook.',
    'GET    /api/v1/sites': 'List your multi-page sites (agent key).',
    'POST   /api/v1/sites':
      'Publish a folder as a multi-page site: { folder_id | folder_title, slug, ' +
      "name?, access?: 'public'|'private' }. Pages serve at /site/<slug>/<page> " +
      'with a shared nav sidebar; access=private gates the site to folder collaborators.',
    'GET    /api/v1/sites/:id': 'Site settings + every page (incl. sync source paths).',
    'PATCH  /api/v1/sites/:id': 'Update name / access / theme / index_document_id.',
    'DELETE /api/v1/sites/:id': 'Unpublish (page URLs restore if you republish).',
    'GET    /api/v1/search':
      'Search. ?site=<slug>&q= searches one published site (public; private ' +
      'sites require a session with a folder role). ?q= alone (agent key) ' +
      "searches the key user's own docs. ?workspace=<slug>&q= (agent key) runs " +
      'HYBRID semantic search across every doc in a shared workspace you belong ' +
      "to — the agentic knowledge search over a team's docs.",
    'GET    /api/v1/workspaces':
      'List the shared workspaces you belong to (explicit member or verified ' +
      'email domain); each entry includes a ready-to-use search_url.',
    'GET    /api/v1/workspaces/:id':
      'Workspace details + your role + roster (members only; 404 otherwise).',
    'POST   /api/v1/sites/:id/sync':
      'Idempotent repo→site markdown sync. Manifest of pages {path, slug?, title?, ' +
      'order?, section?, hash?, markdown|html}; matching hash skips; prune:true ' +
      'archives pages missing from the manifest (never deletes). ≤50 pages/call.',
  },
  webhooks: {
    about:
      'Register a callback URL to be notified of changes — new comments, ' +
      'replies, resolves, versions, content edits. The activity feed ' +
      '(GET .../activity) is the pull-based equivalent.',
    delivery:
      'On an event the server POSTs a JSON payload to the URL. Verify it ' +
      'with HMAC-SHA256 over the raw body, keyed by the signing_secret ' +
      'returned once at registration — header X-HtmlDocs-Signature.',
    event_types: [
      'comment.created',
      'comment.updated',
      'comment.deleted',
      'comment.resolved',
      'comment.unresolved',
      'version.created',
      'document.updated',
    ],
  },
  notes: [
    'A PUT replaces the document and re-derives every region key, so comments ' +
      'anchored to the old content are orphaned — prefer PATCH .../regions/:key ' +
      'for targeted edits. Every API write snapshots the pre-update state to ' +
      'version history, so it stays restorable.',
    'Block API writes use the same structural mutation engine as human edits. ' +
      'Region changes and shell changes are synchronized through Supabase Realtime, ' +
      'so open editors receive agent edits without a manual refresh.',
    'Comments and versions created via the API are attributed to the agent and ' +
      'rendered distinctly from human contributions in the editor.',
    'Agent formatting uses visible UTF-16 character offsets inside one stable block/node. ' +
      'Always include expectedText for region ranges or target_checks for structured commands. ' +
      'A conflict returns HTTP 409 instead of overwriting newer work.',
    'For cleanup, prefer semantic hierarchy over decoration: one title, consistent heading levels, ' +
      'short paragraphs, simple lists, consistent labels, and a final Notes section. Use inline marks ' +
      'only for deliberate emphasis, not spacing or layout tricks.',
  ],
  examples: [
    "curl -X POST <host>/api/v1/docs -H 'Content-Type: text/html' --data-binary @page.html  →  { id, url, editUrl, token }",
    "curl -X POST <host>/api/v1/docs -H 'Authorization: Bearer hdk_…' -H 'Content-Type: text/html' --data-binary @dashboard.html",
    "curl <host>/api/v1/docs/<id> -H 'x-doc-token: <token>'",
    "curl <host>/api/v1/docs/<id>/blocks -H 'Authorization: Bearer hdk_…'",
    "curl <host>/api/v1/docs/<id>/editor -H 'Authorization: Bearer hdk_…'",
    "curl -X POST <host>/api/v1/docs/<id>/editor/commands -H 'Authorization: Bearer hdk_…' -H 'Content-Type: application/json' -d '{\"commands\":[{\"type\":\"set_marks\",\"regionKey\":\"region-abc\",\"from\":0,\"to\":4,\"expectedText\":\"Vibe\",\"add\":[{\"type\":\"bold\"}]}]}'",
    "curl -X POST <host>/api/v1/docs/<id>/blocks -H 'Authorization: Bearer hdk_…' -H 'Content-Type: application/json' -d '{\"after_region_key\":\"region-abc\",\"type\":\"html\",\"content\":\"<svg viewBox=\\\"0 0 100 100\\\"><circle cx=\\\"50\\\" cy=\\\"50\\\" r=\\\"40\\\"/></svg>\"}'",
    "curl -X PATCH <host>/api/v1/docs/<id>/blocks/region-abc -H 'Authorization: Bearer hdk_…' -H 'Content-Type: application/json' -d '{\"content\":\"Updated by an agent\"}'",
    "curl -X PATCH <host>/api/v1/docs/<id>/regions/<key> -H 'x-doc-token: <token>' -H 'Content-Type: application/json' -d '{\"content\":\"<p>New text</p>\"}'",
    "curl -X POST <host>/api/v1/docs/<id>/comments -H 'Authorization: Bearer hdk_…' -H 'Content-Type: application/json' -d '{\"content\":\"Looks great\",\"region_key\":\"region-abc\"}'",
    "curl <host>/api/v1/docs/<id>/pdf -H 'x-doc-token: <token>' -o document.pdf",
    "curl '<host>/api/v1/docs/<id>/pdf?format=a4&landscape=1' -H 'Authorization: Bearer hdk_…' -o report.pdf",
    "html-docs project init ./source --mode document-video --output ./explanation",
    "html-docs-video course init ./source --output ./course-project --title 'Course title'",
    'html-docs-video course build ./course-project && html-docs-video course audit ./course-project',
  ],
} as const

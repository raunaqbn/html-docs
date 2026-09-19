# Document link sharing

Account-authenticated callers can read or change the same settings as the Share dialog.
The caller must be the document owner, a workspace owner/admin, or a system admin.
Editable document tokens and ordinary collaborator grants do not permit managing sharing.
Workspace sharing restrictions and audit events apply to UI, REST, and MCP alike.

`GET /api/v1/docs/:id/sharing` returns current settings.
`PATCH /api/v1/docs/:id/sharing` accepts:

```json
{ "visibility": "unlisted", "share_can_edit": false }
```

Visibility is required: `private`, `unlisted`, or `public`. Link editing defaults to
false if omitted and is always disabled for private documents. Setting private
disables link access; existing collaborators retain their access.
OAuth callers need `documents:read` to inspect and `documents:write` to update.
Agent keys and device sessions are also supported.

Responses contain `id`, `visibility`, `share_can_edit`, `share_url`, `url`, and
`workspace_policy`. `share_url` is null for private documents; `url` then points
to the authenticated editor. For public/unlisted documents, both URLs point to
the share link. Sharing does not publish a website or add a document to a feed.

The authenticated MCP exposes `get_document_sharing({ id })` and
`update_document_sharing({ id, visibility, share_can_edit? })`. Creating a document
still defaults to private. Agents should change sharing only when the user requests it.
The anonymous public MCP does not expose these tools.

Invalid input returns 400; missing account credentials return 401; insufficient
scopes, sharing permission, or workspace policy return 403; missing documents
return 404.

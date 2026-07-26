# Structured blank-document engine

The structured engine is an architectural upgrade for newly created blank
documents. Imported HTML and existing documents remain on the `regions`
engine unless they are explicitly migrated in a future workflow.

## Deploy

1. Apply `scripts/sql/structured_documents.sql` to the Supabase project. It
   also installs the optional highlights table when that feature's standalone
   migration has not already run.
2. Configure:
   - `LIVEBLOCKS_SECRET_KEY`
   - `LIVEBLOCKS_WEBHOOK_SECRET`
   - `STRUCTURED_EDITOR_ENABLED=true`
   - `NEXT_PUBLIC_STRUCTURED_EDITOR_ENABLED=true`
3. Register the Liveblocks webhook URL as
   `https://<host>/api/liveblocks-webhook` and subscribe to `ydocUpdated`.
4. Enable creation for an allowlist with
   `STRUCTURED_BLANK_DOCS_USER_IDS=<user-id>,<user-id>`, or enable it for
   everyone with `STRUCTURED_BLANK_DOCS_CREATION_ENABLED=true`.

Creation and rendering have separate switches. Turning creation off does not
make existing structured documents inaccessible.

## Source of truth

The Liveblocks Yjs room `document-<document-id>` owns realtime structured
content. `structured_document_projections` is the durable, read-only fallback
and contains validated Tiptap JSON, design tokens, compiled standalone HTML,
plain text, and sync timestamps.

The verified webhook refreshes that projection after Yjs updates. Operations
that require current output—publishing, export, version creation, restore, and
AI context generation—refresh from Liveblocks before reading instead of
depending on webhook timing.

If Liveblocks cannot connect, the client shows the latest compiled projection
read-only with a reconnect action. It never opens structured content in the
legacy region editor.

## AI editing contract

Docsmith receives a semantic tree with stable node IDs. It can create
`StructuredCommand` proposals but cannot write the document directly. The
client:

1. loads the stored proposal;
2. revalidates node text hashes and expected attributes;
3. applies the accepted, non-conflicting subset in one local ProseMirror
   transaction; and
4. records the resolution in Supabase.

That transaction uses the collaboration extension's Yjs history. StarterKit's
separate undo manager is disabled.

## Operational signals

`structured_editor_events` accepts the following rollout signals:

- `editor_ready`
- `sync_failure`
- `projection_lag`
- `proposal_conflict`
- `compiler_failure`
- `lost_input`
- `undo_failure`
- `publish_freshness`

Keep the creation allowlist narrow until projection lag, compiler failures,
lost-input reports, and undo failures are acceptably low.

## Verification

Run:

```bash
pnpm --filter @html-docs/editor typecheck
pnpm --filter @html-docs/editor test
pnpm build
```

The shared suite covers schema migrations, stable IDs, sanitization,
deterministic HTML/plain-text/Markdown output, proposal conflict behavior,
first-load initialization, and 100/1,000/5,000-block serialization.

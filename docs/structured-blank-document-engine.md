# Structured blank-document engine

The structured engine is an architectural upgrade for newly created blank
documents. Imported HTML and existing documents remain on the `regions`
engine unless they are explicitly migrated in a future workflow.

## Deploy

1. Apply `scripts/sql/structured_documents.sql` to the Supabase project. It
   also installs the optional highlights table when that feature's standalone
   migration has not already run, creates the durable Yjs update log, and
   authorizes private Supabase Realtime channels for document owners and
   collaborators.
2. Configure:
   - `STRUCTURED_EDITOR_ENABLED=true`
   - `NEXT_PUBLIC_STRUCTURED_EDITOR_ENABLED=true`
3. Enable creation for an allowlist with
   `STRUCTURED_BLANK_DOCS_USER_IDS=<user-id>,<user-id>`, or enable it for
   everyone with `STRUCTURED_BLANK_DOCS_CREATION_ENABLED=true`.

Creation and rendering have separate switches. Turning creation off does not
make existing structured documents inaccessible. Vercel must redeploy after
environment-variable changes; `NEXT_PUBLIC_*` values are compiled at build
time.

## Source of truth

Supabase is the complete structured-document backend:

- `structured_document_projections.yjs_state` contains the initial/compacted
  Yjs snapshot.
- `structured_document_updates` durably appends merged Yjs updates.
- a database trigger sends committed updates to the private
  `structured:<document-id>` Supabase Realtime channel; and
- the projection stores validated Tiptap JSON, design tokens, compiled
  standalone HTML, plain text, and sync timestamps.

The client also polls the authorized state endpoint with a Yjs state vector.
That repairs missed broadcasts and supports access paths that are not eligible
for a private realtime channel. Publishing, export, version creation, restore,
and AI context generation reconstruct current state from the durable Supabase
snapshot plus update log before reading.

If the initial Supabase state cannot load, the client shows the latest compiled
projection read-only with a reconnect action. It never opens structured
content in the legacy region editor.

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

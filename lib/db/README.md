# DB adapter

The second adapter from the [two-target migration plan](/Users/raunaqnaidu/.claude/plans/golden-beaming-sparrow.md). Mirrors the shape of [`lib/llm/`](../llm/README.md).

## Layout

```
lib/db/
├── index.ts                ← server barrel (re-exports impl/public for now)
├── types.ts                ← shared DBAdapter contract (grows per table)
└── impl/
    ├── public/
    │   └── index.ts        ← Supabase service-role admin client
    └── meta/               ← lands in Phase 2 — XDB via @nest/drizzle-xdb
```

## Contract

`DBAdapter` is a tree of typed namespaces, one per table (or coherent group of operations):

```ts
const db: DBAdapter = {
  documents: { getKnowledge, getOwnerId, updateKnowledge, ... },
  accountKnowledge: { get, upsert, ... },
  // …grows as we migrate more files
}
```

**Method conventions:**
- **Throw on DB error.** Callers wrap in try/catch and map to their `{ok, error}` action-layer shape. Not-found is NOT an error; methods return `null` / `''` / `[]` for missing rows.
- **No implicit auth.** Methods that need a viewer take `userId` as an explicit argument. Auth identity lives in `lib/auth/` (separate adapter, not yet landed).
- **No raw query builders.** Methods are intent-named (`updateKnowledge`, not `update({...}).from('documents').eq('id', x)`). Makes the meta impl writeable as plain Drizzle.

## Migration progress

The adapter is being introduced **incrementally**, file by file. Each PR migrates one or more `lib/actions/*.ts` files and grows the contract as needed.

| File                         | Migrated | PR                                |
|------------------------------|----------|-----------------------------------|
| `knowledge.ts`               | ✓        | phase-0-db-adapter (pilot)        |
| `documents.ts` — read paths  | ✓        | phase-0-db-documents              |
| `documents.ts` — write paths | —        | next (updateRegion, createDocument, etc.) |
| `documents.ts` — import paths | —       | next (importGoogleDoc, importPdf, etc.)   |
| `documents.ts` — delete paths | —       | next                              |
| `comments.ts`                | —        | next                              |
| `versions.ts`                | —        | next                        |
| `collaborators.ts`           | —        |                             |
| `publish.ts`                 | —        |                             |
| `chat.ts` + `chat-sessions.ts` | —      |                             |
| `appendix.ts`                | —        |                             |
| `articles.ts`                | —        |                             |
| `images.ts`                  | —        | (also storage adapter)      |
| `sections.ts`                | —        |                             |
| `sources.ts`                 | —        |                             |
| `suggestions.ts`             | —        |                             |
| `tokens.ts`                  | —        | (public-only; drop on meta) |
| `agent-keys.ts`              | —        | (public-only; drop on meta) |
| `comment-ai.ts`              | —        |                             |
| `webhooks-ops.ts`            | —        |                             |
| `app/api/v1/*`               | —        |                             |

## Boundary check

`scripts/check-adapter-boundaries.sh` will gain a `@supabase/*` rule once every `lib/actions/*` file is migrated. Adding it sooner would force the migration into a single mega-PR; the staged approach keeps each PR reviewable.

## Build-time dispatch (planned, Phase 2)

Today `lib/db/index.ts` just re-exports `impl/public`. In Phase 2 it becomes:

```ts
const impl = process.env.DEPLOY_TARGET === 'meta'
  ? await import('./impl/meta')  // Drizzle/XDB
  : await import('./impl/public') // Supabase
export const { db } = impl
```

Both impls satisfy the same `DBAdapter` interface in `types.ts`. The meta impl will use:
- `@nest/drizzle-xdb` for the underlying connection
- A Drizzle schema in `impl/meta/schema.ts` mirroring the 21 Postgres tables
- App-level foreign-key checks (XDB doesn't support FK CONSTRAINTs per the migration plan)
- An explicit `recordEvent()` call in each mutation, replacing the Postgres trigger on `document_events`

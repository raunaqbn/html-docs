# Document performance and rollout

## Reproduce locally

Use Node 24, the pinned pnpm and PostgreSQL 16 tools. From the repository root run

```sh
node --conditions react-server --import tsx scripts/benchmark-docs.ts
bash scripts/benchmark-postgres.sh 4e01e31
```

The GET benchmark uses the real route and Supabase client, with an in-process
PostgREST fixture delaying each response by 20 ms. It discards one warm-up
and reports the median of nine reads by an owner API key. For the original
measurement, run the same script against the application at `4e01e31`.
Bytes count uncompressed database response bodies, including the shell and
regions. The external JSON format stays the same.

The SQL script starts a disposable local cluster on a private Unix socket.
It creates minimal tables and runs five rolled-back trials per variant.
Each trial prints search, insert and replacement times in that order. The
fixture has 1,000 documents with 25 regions each, spread over 100 sites.
The query matches every region and forces evaluation of snippet text for
the ten matching pages in one site. This makes the cost of generating
headlines before scoping particularly visible. The SQL timings exclude the
HTTP layer, parsing, version snapshots and Yjs initialization.

| Workload | Before | After |
| --- | ---: | ---: |
| GET, 2,501 regions | 144.4 ms | 124.1 ms |
| GET database calls | 6 | 5 |
| GET database response bytes | 1,186,932 | 742,707 |
| Insert 2,501 regions in one statement | 282.9 ms | 65.8 ms |
| Replace 2,501 regions with revision check | 1,395.9 ms | 84.9 ms |
| Scoped search including headlines | 599.6 ms | 5.6 ms |

These are synthetic medians on a development VM. A 60-second production
stall was not reproduced. No deployed database was used.

## Rollout checks

1. Check the target schema and take a copy of the current function and
   trigger definitions. Verify `replace_region_document`, `content_revision`,
   version tables, and the Yjs generation checks from
   `scripts/sql/region_yjs_collaboration.sql`. Replacement requires the
   atomic function. Never run the whole collaboration migration as a shortcut
   to roll back triggers.
2. Check for equivalent existing indexes and confirm the unique constraint
   on `editable_regions(document_id, region_key)`. Apply
   `scripts/sql/document_hot_paths.sql` with psql and `ON_ERROR_STOP=1`
   outside a transaction. It builds indexes concurrently and replaces the
   revision triggers in one short transaction. If a concurrent build stops,
   inspect `pg_index.indisvalid` before retrying. Reapply the trigger block
   last if the collaboration migration is replayed.
3. On existing FTS installations apply only the `CREATE OR REPLACE FUNCTION
   search_pages` statement from `scripts/sql/search_fts.sql` to avoid
   rebuilding the vector triggers. Check title-only, body, owner and site
   hits. Archived pages have null slugs and stay out of public search.
4. In staging, exercise fresh create, region PATCH, stale If-Match, large
   document GET, site sync, prune and private site access. Record p50/p95/p99,
   504s, response bytes, database latency and origin request volume. Compare
   `Server-Timing` for `auth_doc`, `regions` or `comments` and `total` with
   client wall time. Time outside the handler includes routing and cold start.
   Public HTML revalidates on every request. A 304 saves transfer but still
   performs the access check and render. Existing cached responses may need
   a one-time purge during rollout.

For rollback, restore the prior search function and the original row trigger
in a transaction that also removes the two statement triggers. Keep the
indexes unless measurements justify removing them. Both trigger strategies
increment the revision by the same number of affected rows. The benchmark
checks mixed-document inserts, upserts, deletes, single edits and stale writes.

## Sync contract

- Send fresh populated HTML for a new page, or use a targeted region PATCH
  for edits. A GET returns a shell plus region rows. Reconstruct the HTML
  before full replacement and use the numeric ETag as If-Match. Shell-only
  payloads and replacements that would empty existing regions return 422.
- Keep stable block or region IDs to retain comment anchors. A replacement
  without stable IDs can still detach comments. Script-generated pages with
  no static content may still require a script-free editable snapshot.
- Use a complete manifest for `prune: true`. Never prune an individual chunk.
  Inspect per-page results. Content replacement and site metadata are
  separate writes. A metadata failure can leave changed content or an
  unattached private document. Inspect the returned document ID before a
  retry. Avoid overlapping sync runs for the same site.

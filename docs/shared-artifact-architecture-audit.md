# Shared artifact platform: architecture audit and build plan

Date: 2026-09-15. Scope: architecture-wide repository inspection, targeted local
tests, and synthetic Markdown probes. No production data, credentials, deployed
schema, external services, or authenticated browser flows were exercised. This
is not a claim that every line in the repository was reviewed.

## Decision

Build HTML Docs around **a durable artifact identity, preserved revisions,
format-aware collaboration, and permission-aware retrieval**. Let different
agents contribute to the same artifact and return later with useful context.
The Muse-style library is how people browse this system.

Keep the existing HTML/structured editors, Supabase storage, collaboration
services, and pgvector retrieval. Introduce a common artifact service around
them. Do not make HTML conversion a prerequisite for saving, reviewing, or
searching a file. Markdown is a primary artifact format, including source files
whose syntax or size makes rich editing unsuitable.

The most compelling end-to-end experience is:

1. An agent saves `research.md`, its supporting spreadsheet, and a video.
2. The user gets stable links immediately and reviews the original artifacts.
3. Comments target a paragraph, cell range, or timestamp.
4. A second agent reads feedback and relevant source sections, proposes a change,
   and commits a revision without overwriting intervening work.
5. Later searches find the relevant section in the latest permitted revision;
   answers cite the exact source location. Original revisions remain available.

That complete loop is the release criterion, beyond accepting more extensions.

## 1. Current architecture and reusable foundations

| Boundary | Main code inspected | Current behavior |
| --- | --- | --- |
| Artifact identity | `packages/editor/src/model/types.ts`, `lib/actions/documents.ts` | `documents` carries ownership, sharing, folders, source metadata, and editor state. `type` is HTML/PDF/audio/video; Markdown uses HTML type plus `source_format=markdown`. |
| Agent entry points | `app/api/v1/docs/route.ts`, `docs/_shared.ts`, `docs/[id]/route.ts`, `lib/mcp/server.ts` | REST accepts HTML/Markdown, returns URLs/revisions, and supports document updates. MCP creation takes HTML; reading returns editor-shaped content. |
| Native files | `lib/document-files.ts`, native import/file URL functions in `lib/actions/documents.ts`, `scripts/sql/document_native_files.sql` | Private original PDF/audio/video objects, signed URLs, 50 MiB configured native limit; older PDF path uses a separate bucket convention. |
| Import/conversion | `components/artifact-import-dialog.tsx`, `lib/office-parser.ts`, `lib/clipboard-import.ts` | Office content becomes HTML; images become embedded figures; Markdown opens the structured editor. |
| Markdown | `packages/editor/src/structured/markdown.ts`, `lib/structured-documents.ts`, `lib/markdown-to-html.ts`, `apps/desktop/src/main/vault/markdown-file.ts` | GFM parsing, source column, frontmatter handling, structured projection, and a separate desktop HTML/Markdown conversion path. |
| Collaborative editing | `hooks/use-collaborative-regions.ts`, `lib/region-yjs.ts`, `lib/structured-documents.ts` | Legacy region sync, eligible-region Yjs, and structured Yjs. This is already more than the older two-backend overview suggests. |
| Review/history | `lib/comments-api-ops.ts`, `lib/versions-api-ops.ts`, REST comments routes, PDF/media viewers | Comments/replies/resolution, structured/region history, PDF and media anchors. Existing snapshots do not version original binary objects. |
| Identity/access | `app/api/v1/_auth.ts`, `lib/access/document-access.ts`, folder/workspace policy modules | Agent keys, OAuth/device principals, link credentials, document/folder/workspace inheritance. Actor display attribution already exists. |
| Events | `lib/webhooks-ops.ts`, `scripts/sql/document_events.sql`, `scripts/sql/webhooks.sql` | Activity events, webhook fan-out, signatures, retries, and delivery limits exist. Reuse them for the feedback loop. |
| Discovery | `app/documents/page.tsx`, `components/documents-list.tsx`, dashboard sidebar/search, `lib/actions/folders.ts` | Folders and grid/list exist; current location search and separate video-project listing do not form one artifact library. |
| Indexing | `lib/workspace-indexer.ts`, `lib/search/indexing.ts`, index job/enqueue migrations | Cron-driven extraction from rendered text, fixed overlapping chunks, embeddings, retries, and initial-index reconciliation. |
| Retrieval/RAG | `lib/search/retrieve.ts`, `answer.ts`, `answer-core.ts`, `scripts/sql/search_workspace.sql`, REST/MCP search | Hybrid retrieval with keyword fallback, citations, generated/extractive answers, aggregate readiness UI. |
| Agent distribution | `public/agents/skill.md`, plugin/MCP definitions, desktop sync client | Existing integrations can evolve. The general published CLI source was not found here; the canvas and HTML-video packages are separate tools. External CLI parity remains to verify. |

No database replacement, second vector database, or editor rewrite is justified
by this inspection. Heavy extraction needs a worker boundary, but provider
selection and deployment sizing require measurement rather than assumptions.

## 2. Ranked implementation gaps

Priority means recommended implementation order. “Observed” is directly visible
in code/probes; “inferred” describes the consequence requiring integration tests.

### P0 — trust and correctness prerequisites

**A. Preview access bypass — observed code path.**
`app/api/thumbnail/[id]/route.ts` calls cached `getRenderedHtml(id)` without a
viewer check. That helper reads with the admin client. `proxy.ts` and
`lib/supabase/middleware.ts` do not gate this API path. A document ID is sufficient
for this handler to attempt to return its content; cache-control marked private
does not authorize a request. Check access before cache reads and response
construction. Isolate active HTML beyond removing script tags, and audit the
exported server-action helper's callers/exposure. Production impact was not tested.

**B. Workspace search can use stale access scope — observed predicates;
cross-workspace exposure is an inferred race.**
`search_workspace_chunks` filters `document_chunks.workspace_id`. Moving a
document only queues an asynchronous reindex; the final join does not recheck
its current workspace. Until reindexing, old workspace members may receive its
passage. Keyword fallback already checks the current root workspace, so paths
disagree. Resolve eligible current artifacts before retrieval, include root/tab
inheritance, and recheck access for passage expansion and citations. Test moves,
revocation, and delayed workers.

**C. Native import trust boundaries are uneven — observed.**
`importPdfAsNative` takes a caller-provided storage path and downloads through
the admin client without checking that the object belongs to that uploader.
`importMediaAsNative` checks an owner prefix and supplied size/MIME, but does not
verify that a corresponding uploaded object exists with those properties before
inserting its document. Both accept folder IDs without an explicit folder-target
authorization in those functions. Use a server-issued upload record binding
principal, scope, object, expiry, and expected content; finalize only after
checking the stored object and destination access. Do not accept arbitrary paths.

**D. Existing transcription is not safe to reuse as a generic worker — observed.**
`app/api/transcribe/route.ts` calls a paid provider and inserts supplied
document/session IDs through the admin client without an auth/access check in
the handler; the proxy does not add one. Bind requests to authorized artifacts,
enforce size/processing budgets, and validate session ownership. This endpoint is
for recording segments, not an automatic native-upload indexing pipeline.

**E. Index jobs can lose a concurrent edit — inferred from queue lifecycle.**
The worker reads pending jobs without claiming a lease. The enqueue trigger
coalesces edits into the same pending row. An edit during embedding can update
that row, after which the worker marks it done for the older content. There is
no requested/completed revision comparison. Two workers can also process the
same job. Introduce atomic claim/lease, immutable target revision, and completion
conditional on that revision. Keep newly requested work pending.

**F. Slug lookup exposes a collaboration credential — observed code path.**
`GET /api/v1/docs?slug=...` runs before account authentication and returns
`share_token` and a token-bearing editor URL from an admin query. It does not
check current document visibility or publication state in this branch. Keep
public URL discovery separate from authenticated capability retrieval; never
return collaboration credentials from a public lookup. Whether a disclosed token
permits editing depends on the document's link-edit settings; this was not tested
against live documents.

### P1 — durable agent artifact contract

- **No format-independent save:** REST create is HTML/Markdown; MCP create is
  HTML-only; native upload actions depend on browser sessions. A shared
  upload/finalize/create-revision service must serve REST, MCP, and UI.
- **Originals and derivatives are conflated:** Office originals disappear along
  the conversion path; Markdown source is rewritten from the editor projection;
  images become HTML artifacts. Keep original source revisions separately.
- **Creation retries can duplicate artifacts:** MCP explicitly declares creation
  non-idempotent; inspected create routes do not use an idempotency key. Use a
  principal-scoped key plus request digest and return the original result on retry.
- **History is editor-specific:** region/structured snapshots preserve editable
  state but not binary generations. Add immutable original-file revisions,
  content hashes, provenance, and revision-based download/restore.
- **Conflict protection needs one contract:** HTML replacement passes an expected
  revision into its atomic replacement RPC. Markdown checks the ETag earlier,
  then compares a separately refreshed content projection before writing Yjs and
  metadata in multiple steps. An intervening change can become the comparison
  baseline after the client's ETag check. Require atomic base-revision enforcement
  for wholesale replacements; do not remove existing CRDT collaboration.
- **Agent context is too coarse:** MCP `read_doc` takes only an ID and returns
  full structured content/plain text or blocks. Add outline, section/line range,
  pagination, revision, and byte/token budgets for large files.

### P1 — usable collaboration and retrieval

- REST supports PDF/media/structured anchors that MCP `add_comment` cannot
  express consistently; MCP validates an anchor against `editable_regions`.
  Publish one typed anchor/capability contract for both interfaces.
- Native images, sheets, and slides need appropriate annotation views. “Native
  collaboration” initially means comments/review/revisions for these formats;
  it must not imply an Excel engine or simultaneous binary editing.
- Uploaded audio/video are indexed from `media-metadata`, not spoken content.
  PDFs get flattened extracted text; image OCR and Office/media extraction must
  feed a common source-located representation.
- Indexing currently discards everything after 200 chunks and records no partial
  coverage. A blank marker chunk also counts as an indexed document in aggregate
  status. Separate persisted, extracted, partially indexed, and fully indexed.
- Hybrid SQL returns a best chunk per document, reduced to 300/500 characters.
  `prepareKnowledgeSources` deduplicates by document and caps eight sources.
  This is useful discovery but insufficient evidence for many detailed answers.
  Retrieve multiple passages, expand adjacent context, then cite locations.

### P2 — compelling product surface

Unify categories, folders, workspaces, uploaded/generated media, content previews,
and metadata search. Add visible producer, latest revision, unresolved feedback,
and processing coverage. Keep `Search artifacts` (find sources) and `Ask` (answer
from sources) distinct. Filters should include Markdown, type, workspace,
producer, and processing state. Preserve the public `/artifacts` feed route.

## 3. Markdown must be a primary format

### Existing strengths

REST accepts `text/markdown` or a Markdown JSON field and serves Markdown via
content negotiation. Structured GFM covers headings, tasks, code, links, and
tables. Frontmatter is retained outside editor content, with newline
normalization. Existing targeted tests pass for these supported behaviors.

### Source fidelity

The local round-trip probe produced these results:

| Input | Serialized result |
| --- | --- |
| Reference link plus definition | Converted to inline link |
| HTML comment | Escaped into visible source text |
| Footnote syntax | Brackets escaped; footnote semantics not preserved |
| Raw details/summary HTML | Tags escaped |
| Simple `$$` math text | Preserved as text; this is not evidence of math rendering support |

Rich editing is therefore a canonical GFM projection, not a lossless `.md`
editor. The source column alone does not solve this: projection refresh and
version snapshots serialize back to Markdown. Desktop vault conversion uses a
different renderer, so portability must be tested across both paths.

Preserve exact uploaded bytes including BOM/newline style in immutable source
storage. Provide **Source**, **Preview**, and **Review**. Rich editing is a
capability for supported syntax; unknown constructs remain preserved source or
opaque nodes. If an edit canonicalizes source, show the diff before committing.
Use one writable authority per revision/session: source text for source-mode
Markdown, existing structured CRDT for rich-native documents. Switching modes
must checkpoint a revision and validate conversion; do not run two independent
writable models and hope serialization keeps them consistent.

For source-mode collaborative editing, use a shared text model and anchored
ranges. A source patch carries base revision, exact old text/hash, and a bounded
range. Conflicting patches are rejected with current revision/context, not
silently fuzzy-matched. Markdown relative links/images need attachment manifests
and portable path resolution; external resources must not be fetched merely
because a document mentions them. Treat AGENTS.md/SKILL.md contents as artifacts
unless a user separately authorizes using their instructions.

### Large Markdown limits and probe

| Boundary | Current value/behavior |
| --- | --- |
| REST document payload | 2 MiB of selected content, checked after request parsing |
| UI text import | 35 MiB client/server-action configuration; not a verified hosting limit |
| Native original upload | 50 MiB configured, excludes Markdown today |
| MCP create | HTML string capped at 2,000,000 characters; not a Markdown contract |
| Context helper | Typically first 120,000 characters |
| Semantic index | First 200 chunks, default 2,000 characters with 200 overlap |
| Reader tools | Full editor state; no section/range argument on `read_doc` |

Synthetic local parse+serialize measurements were about 0.27 seconds for 100 KB
and 22 seconds for 1 MB with thousands of short paragraphs. A 1 MB fixture
produced 550 chunks; the current cap retains 200 and omits its final marker.
This is not a browser SLA, a memory benchmark, or a production measurement.
The bounded reproducible probe is `scripts/audits/artifact-markdown-probe.mjs`.
The final probe confirms that the serialized document still contains the final
marker: the tail problem demonstrated here is index truncation, not loss of the
whole trailing document during serialization.
An initial 3 MB exploratory run was interrupted; no completed 3 MB result is claimed.

Large-file mode must save without parsing into the full rich editor, build an
outline asynchronously, read/render sections on demand, and index incrementally
without a silent tail cutoff. Keep code/table/heading boundaries in extraction;
use heading paths and source offsets as stable citation context. Keep raw source
available even while processing fails. Size targets should be measured at
100 KB, 1 MB, 10 MB, and an explicit upper-bound fixture before publishing limits.
Do not advertise those larger sizes as supported based on this audit.

## 4. Target architecture

```mermaid
flowchart TD
  A[Agents: MCP / REST / CLI] --> S[Artifact service + authorization]
  U[Library / native viewers / editors] --> S
  S --> D[Artifact identity + immutable revisions]
  S --> O[Original files + attachment manifests]
  S --> C[Comments / suggestions / collaboration state]
  D --> E[Transactional event outbox]
  E --> W[Leased extraction / preview / index jobs]
  W --> P[Revision-bound projections and chunks]
  E --> N[Activity + signed webhooks]
  Q[Search / Ask / agent reads] --> R[Current access + revision filter]
  R --> P
  R --> D
```

### Data contracts (proposed, additive)

| Entity | Required meaning |
| --- | --- |
| Artifact | Stable ID, scope/owner, title, kind, MIME, current revision, permissions; existing document IDs remain canonical during transition. |
| Revision | Immutable ID, parent/base revision, original asset or editor checkpoint, hash/size, actor/integration/task provenance, commit time. |
| Asset | Private object plus verified format/length/hash and original filename. Attachment manifest maps portable paths to assets. |
| Representation | Preview, extracted text, transcript, or structured projection tied to revision and processor version, with status/coverage/error. |
| Anchor | Artifact + revision + discriminated location: block/range, source lines/quote, PDF page, image rectangle, sheet/range, slide, or time range. |
| Chunk | Revision, representation, passage/neighbor IDs, heading/location, searchable text, embedding model/version, coverage. |
| Upload session | Principal, destination, expected file, object path, expiry, finalization result. |
| Mutation receipt | Idempotency key + principal + request hash + persisted response; reusing a key for different input is an error. |
| Job/event | Revision target, lease, attempts, progress/cursor, processor version, delivery/processing state. |

Start with `documents` as the identity/access record and add revision/asset/
representation tables. Avoid duplicating all comments and permissions into a
parallel artifact universe. Hide physical storage behind `ArtifactService` and
format adapters; existing routes become compatibility clients. A later physical
rename is unnecessary for delivering the experience.

### Proposed agent operations

- `save_artifact`: inline text or upload session reference; title, format,
  destination, provenance, and idempotency key. Returns ID, revision, stable URL,
  capabilities, and processing status. Saving never implies publication.
- `begin_upload` / `complete_upload`: direct storage transfer, validated before
  finalization. Resumable transfer for large files; no large base64 tool payloads.
- `read_artifact`: metadata, original, outline, or section/range; revision and
  bounded response size required for predictable context use.
- `revise_artifact`: exact base revision and patch/replacement; conflict result
  includes enough current context to recover. Preserve comments against history.
- `comment` / `reply` / `resolve`: same anchor schema through UI/REST/MCP.
- `search_artifacts`: permissions and scope plus type/producer filters; multiple
  passage hits with locations. `ask_artifacts` optionally produces grounded answers.
- `get_changes`: cursor-based events; extend existing signed webhooks with revision
  and processing events. Revocation applies to future deliveries as well as reads.

These names are conceptual contracts, not endpoints implemented by this audit.
Expose supported operations per format so agents never infer editability from
an extension. Preserve existing API/MCP publication restrictions unless product
policy changes explicitly.

### Commit and processing invariants

1. Upload bytes, verify them, then atomically commit revision, current pointer,
   receipt, and outbox event. Orphaned uploads have expiry/cleanup.
2. Original save success is independent of preview/index success.
3. Workers process immutable revisions and claim leases atomically. Newer edits
   cannot be accidentally marked indexed by an older job.
4. Build a new index generation before promoting it. Query one coherent
   generation; if serving an older one temporarily, label it and its revision.
5. Authorization uses current identity/access metadata, not cached chunk scope.
   Applies to originals, previews, exported source, comments, citations, and RAG.
6. Restore creates a new current revision pointing to restored content. History
   and review anchors remain inspectable; unmappable anchors are marked outdated.
7. Deletion makes artifacts ineligible immediately; asynchronous cleanup handles
   objects, derived assets, chunks, and delivery state according to retention.

## 5. Delivery plan and acceptance gates

| Step | Work | Gate |
| --- | --- | --- |
| 0. Correctness baseline | Preview/import/transcription authorization, live search scope, queue claim/revision handling; establish relevant clean CI | Unauthorized original/preview/search reads fail; moves/revocations work with worker paused; mid-index edits remain queued. |
| 1. Common persistence | Artifact service, immutable revisions/assets, verified uploads, idempotency, provenance, compatible document IDs | Two different agent clients save Markdown/media through the same contract; retries produce one artifact; original download hashes match. |
| 2. Markdown vertical slice | Original/source/preview modes, source fidelity, bounded range reads, large-file storage and outline | Complex syntax survives unchanged download; late-file content can be read; source-vs-rich conversion is explicit; concurrent stale revisions rejected. |
| 3. Review and sharing | Shared typed anchors, binary history, agent/UI parity, change notifications | Human comments and another agent's revision remain linked; current and historical links open correct content; stale anchors are visible. |
| 4. Native content retrieval | Structured extraction, OCR/transcript integration, resumable chunking, coherent generations, precise citations | A question targeting the last section/page/time range retrieves it; skipped/failed coverage is visible; permission changes apply immediately. |
| 5. Artifact library | Muse-inspired categories/previews with existing design system; search, filter, folders, review/status metadata | Mixed personal/workspace libraries paginate beyond 1,000 items and work on mobile; uploaded videos and video projects open correctly. |
| 6. Agent packaging and release | Align SDK/CLI/MCP/skills, quotas, limits, dashboards and regression tests | Run the full two-agent + human review + cited retrieval demo with Markdown, PDF, image, spreadsheet, slides, audio, and video. |

Do not postpone all indexing until after the UI: step 2 needs range reads, step 3
needs revision identity, and step 4 should run on the same Markdown vertical
slice before expanding extraction formats. Full Office editing, media editing,
and semantic visual-video understanding are separate capabilities, not implicit
requirements for an artifact storage/review release.

## 6. Validation performed and still required

**Performed locally:**

- Targeted Markdown API, structured Markdown, desktop vault Markdown, native type,
  and direct access policy tests: **16 passed**.
- `pnpm test:knowledge`: failed in the existing personal Ask/navigation contract
  test because the current dashboard sidebar lacks the expected `/chat` link.
  This is a baseline failure; no application changes were made here.
- `pnpm exec tsc --noEmit`: **23 existing TypeScript diagnostics**, including
  structured editor, PDF export, transcription, and other routes. Current Next
  configuration ignores build type errors, so a successful build would not prove
  the type check passes.
- Synthetic Markdown round-trip and chunk-cap probes. See companion results;
  timings vary by environment. No embedding/provider requests were sent.

Evidence files: `docs/artifact-audit-evidence/markdown-probe.json`,
`focused-tests.txt`, and `typecheck.txt`. Reproduce the bounded larger probe with
`node --import tsx scripts/audits/artifact-markdown-probe.mjs --large`.
The focused test command was:

```sh
node --import tsx --test packages/editor/src/structured/markdown.test.ts apps/desktop/src/main/vault/markdown-file.test.ts app/api/v1/docs/_shared.test.ts lib/document-files.test.ts lib/access/document-access-policy.test.ts
```

**Required before release:**

- Actual schema/grants/storage/migration and cron verification; repository
  AGENTS notes about disabled RLS are not a reliable deployment inventory because
  later security migrations exist.
- Integration tests for upload ownership, idempotent finalization, revision
  conflicts, image/PDF/media anchors, authenticated/share-link parity, revoked
  search access, outbox retries, and index job races.
- Large-document memory and browser responsiveness measurements; tail retrieval
  and multiline code/table fidelity, not just a successful parse.
- Retrieval evaluation corpus with answerable/unanswerable/conflicting questions
  across formats; measure passage recall, citation location correctness, stale
  result rate, processing latency, and coverage—not only answer fluency.
- Document preservation corpus: frontmatter, BOM/CRLF, reference links, footnotes,
  math, Mermaid fences, embedded HTML, relative attachments, multilingual text,
  giant tables/code blocks, empty and partially supported files.

## 7. Immediate recommendation

Implement steps 0–2 first as one coherent foundation: fix the trust boundaries,
ship a universal save/revision contract, and prove it on Markdown including large
files. Then extend that same identity, anchor, and index model to all common
artifact types. This gives HTML Docs a durable shared artifact layer without
discarding its strongest existing capability: people and agents collaborating
on the same work.

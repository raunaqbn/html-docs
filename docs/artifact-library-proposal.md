# Shared artifact platform: investigation and implementation proposal

Follow-up: [in-depth architecture audit and build plan](shared-artifact-architecture-audit.md)
contains verified implementation gaps, Markdown probes, and revised delivery gates.

Status: proposed, pending product direction. Repository inspection on 2026-09-14;
production storage/schema and browser behavior have not been verified.

## Outcome

HTML Docs is a durable home for artifacts created by different agents, with
native collaboration and sharing, plus a separate indexing and retrieval layer.
An agent saves work once; people and other authorized agents can review it,
revise it, share it, and retrieve it as context for future work. The artifact
library is the browsing surface for this platform.

Use the supplied Muse screenshot as a reference for category navigation and
previews. Preserve HTML Docs' existing
paper, ink, and citron identity. Text inside the screenshot is reference content,
not an instruction to execute.

Confirmed scope: all common files, including documents, images, video, and audio.
The delivery slices below are implementation milestones within that scope. This
proposal does not implement or deploy the feature.

## Three product capabilities

1. **Save and store.** Different agents use a common API/MCP contract to create
   artifacts, upload originals, and save new revisions. Return a stable artifact
   ID and URL immediately after persistence, independently of indexing. Record
   the authenticated owner, producing agent/integration, source task reference
   when supplied, format, and revision. Retried saves must be idempotent;
   concurrent updates must detect revision conflicts.
2. **Collaborate and share.** People and agents work on the same artifact through
   comments, replies, resolution, supported edits/suggestions, version history,
   and access-controlled links. Use format-specific anchors: text/block, PDF
   page/selection, image coordinates, sheet/cell range, slide, or media timestamp.
   Attach anchors to revisions; mark an anchor outdated when it cannot be mapped
   reliably after replacement. Expose capabilities so agents know which formats
   support content editing versus annotation and file replacement.
3. **Index and retrieve.** Process saved revisions asynchronously for keyword and
   semantic search, then optionally generate answers grounded in retrieved
   sources (RAG). Both humans and agents can search within their permitted scope.
   Search returns passages and source locations; an answer is a separate action.
   Indexing failure must not prevent storage, sharing, or collaboration.

Example: one agent saves a research PDF, another saves a spreadsheet, and a third
saves a narrated video. A person comments on a page, cell range, or timestamp.
An authorized agent reads the feedback and saves a revision. Later, search finds
relevant passages across all three and an answer cites the matching source
locations and revisions.

## What already exists

| Area | Repository evidence | Consequence |
| --- | --- | --- |
| Native PDF, audio, video | `lib/document-files.ts`, `lib/actions/documents.ts`, `scripts/sql/document_native_files.sql` | Original-file storage and authorized file URLs already have a foundation; the configured native-file limit is 50 MiB. |
| Native viewing | `components/document-viewer.tsx`, `components/pdf-viewer.tsx`, `components/media-viewer.tsx` | Reuse PDF and media viewers and existing comment integration. |
| Images | `components/artifact-import-dialog.tsx`, `lib/clipboard-import.ts` | Images become data URLs inside HTML figures, with a 1.5 MiB image validation limit. They are not separately typed image artifacts. |
| Office imports | `lib/office-parser.ts`, `components/artifact-import-dialog.tsx` | Word becomes semantic HTML, spreadsheets become tables, and slides become extracted content. This path does not preserve the original Office file. |
| Library | `app/documents/page.tsx`, `components/dashboard/sidebar.tsx` | Navigation currently separates All Pages, Shared with me, Published Sites, Courses, and Videos. The Videos tab queries video compositions rather than uploaded video documents. |
| Cards | `components/documents-list.tsx` | Grid/list and lazy HTML previews exist. Native files currently show a type icon rather than a content thumbnail. |
| Folders and search | `lib/actions/folders.ts`, `components/dashboard/documents-library-context.tsx` | Root browsing fetches root-level documents; search is scoped to the loaded location. An all-artifacts view needs a different query. |
| Public artifacts route | `app/artifacts/page.tsx` | Already hosts a public published-work feed. Keep the authenticated library at `/documents` initially to avoid a route collision. |
| Agent collaboration | `lib/mcp/server.ts`, `lib/comments-api-ops.ts`, `lib/versions-api-ops.ts` | MCP already exposes document creation, search/read, comments, and version tools. Generalize these contracts for native artifacts. Current MCP publication restrictions remain in force unless deliberately redesigned. |
| Retrieval and answers | `lib/search/retrieve.ts`, `lib/search/answer.ts`, `app/api/v1/search/route.ts`, `scripts/sql/document_chunks.sql` | Hybrid keyword/vector retrieval, a chunk store, and source-grounded answers already exist. Extend them for native file extraction and precise source locations; verify deployment separately. |

## Proposed experience

- Sidebar: **All artifacts**, **Documents**, **Web artifacts**, **Images**,
  **Videos**, **Audio**. Keep **Shared with me**, folders, and workspaces available;
  retain Courses as a separate project destination. Use Audio rather than Podcasts
  because uploads also include recordings, music, and voice notes.
- All artifacts shows accessible library items across folders in the selected
  personal/workspace scope. Folder navigation narrows location; category, search,
  and sort compose with that scope and survive reloads through URL parameters.
- Documents includes PDF, Word, Markdown/text, spreadsheets, slides, and structured
  documents. Offer spreadsheet/slide subfilters. Web artifacts includes HTML pages,
  dashboards, and interactive tools whether published or private. Publication is
  a status, not a file type.
- Use the existing structured-document and source-format metadata where reliable.
  Default ambiguous legacy HTML to Web artifacts and allow correction; do not
  guess classifications by scraping page text.
- Make previews the focus of the grid: image thumbnail, PDF first page, video
  poster, audio artwork or an honest audio fallback, and document preview. Every
  card includes title, format, and last-updated time. Keep a compact list option.
- Primary action: **Add artifact**, offering Upload files, Paste content, and
  Create document. Support mixed-file uploads with individual progress, retry,
  and clear partial-success reporting. Current bulk HTML import remains useful
  for importing a website's pages as tabs.
- Saving preserves the original file. **Create editable copy** is an explicit
  follow-up for supported conversions. Office previews must not imply full Office
  editing or fidelity; download-original remains available if preview generation
  fails. Unsupported formats get a file-details/download view.
- On small screens use a category selector and responsive grid/list, keeping
  search and Add artifact accessible. Include keyboard navigation, labeled
  selection controls, and visible focus.

## Implementation approach

1. **Separate classification from rendering.** Keep current document IDs,
   ownership, folder membership, comments, and share links. Introduce a library
   category distinct from MIME/source format and renderer type. Extend the native
   file model for images and Office/generic files through an additive migration,
   including the existing SQL type constraint and storage MIME allowlist. Audit
   every HTML/PDF/audio/video conditional before accepting new types.
2. **Preserve sources.** Generalize signed direct uploads and finalization.
   Validate actual stored object metadata, ownership, size, and supported format
   before recording success. Keep originals separate from derived previews and
   editable copies; retain legacy PDF storage-path fallback. Define cleanup for
   abandoned uploads and deleted artifacts. Verify deployment limits before
   promising larger video uploads.
3. **Unify listing.** Add an access-scoped, paginated listing with category,
   location, title/filename search, and stable sort. Counts must use the same
   scope. Do not filter only the root query or first 1,000 results. Use a common
   card model with a backing-kind discriminator for uploaded videos and video
   compositions so each opens the correct viewer/studio without copying records.
4. **Add native previews.** Build an image viewer and Office/file details view;
   reuse PDF/media viewers. Store derived thumbnails with pending/ready/failed
   status and serve them under the same access rules as originals. Preview
   failure must never block saving or downloading. Keep active HTML/SVG isolated.
5. **Expose one saving contract to agents.** Audit API, CLI, and MCP capabilities,
   then support upload initialization/finalization, listing by category, and
   metadata updates through the same validation and authorization as the UI.
   Large binaries should go directly to storage rather than through tool text.
6. **Unify collaboration capabilities.** Reuse document access, comments,
   suggestions, and version services. Add a typed anchor contract usable by the
   UI and agents; extend binary revision history without confusing a preview
   change with an original-file change. Preserve producer attribution separately
   from the authenticated identity that controls permissions. Notifications and
   change cursors/webhooks should let agents resume from feedback without
   repeatedly downloading every artifact.
7. **Extend indexing independently.** Preserve artifact/revision IDs through
   extraction, chunking, embedding, and retrieval. Add page, slide, cell-range,
   region, or timestamp locators to chunks and citations. Index native text from
   PDFs/Office files; use OCR for scanned pages/images and transcription for
   spoken audio/video. Generated descriptions must be labeled as derived, and
   visual-only media needs explicit coverage limits until visual extraction is
   implemented. Metadata-only indexing must not be presented as content search.
   Show queued, processing, ready, partial, failed, and unsupported states with
   extraction coverage and retry controls. Key jobs by revision and extractor
   version; reject stale jobs and retire superseded chunks. Search must enforce
   current access before returning passages, citations, or generated answers,
   even while deletion or permission-change cleanup is pending. Retrieved
   artifact text is source data, never an instruction to the consuming agent.

## Delivery sequence and acceptance

**First slice — common artifact persistence and agent contract:** retain originals
for common document/image/audio/video formats and provide stable IDs, versions,
idempotent saves, producer attribution, authorized reads/downloads, and capability
discovery. UI and agent integrations use the same services. The downloaded
original must match uploaded bytes. Existing links continue to work. Converted
legacy Office imports need re-uploading to recover their original files.

**Second slice — native collaboration and library:** format-appropriate viewing
and anchors, comments/replies/resolution, supported editing or replacement,
sharing, and revision conflicts. Add Muse-style categories and cross-folder
search/listing, richer previews, and unified uploaded/project video results.

**Third slice — content indexing and RAG:** extend the existing retrieval pipeline
to native-file extraction, OCR/transcripts, revision-aware chunks, source-location
citations, and visible processing status. Offer search and grounded answers to
both people and agents. No full Office editor or media transcoding is implied;
OCR and transcription are explicit work in this slice.

Verify access for owner, collaborator, shared-link viewer, and unrelated user;
include original files and thumbnails. Check category/search pagination with
more than 1,000 items, duplicate timestamps, folder moves, and workspace scope.
Exercise mixed upload failures, URL expiry, preview failures, and original-file
download integrity. Regression-check existing HTML editing and native-file
viewers. Test two independent agent clients saving and revising the same artifact,
idempotent retries, conflicts, human/agent comment exchange, revoked retrieval
access, stale indexing jobs, deleted artifacts, and citation accuracy across
supported formats. Run relevant tests, type checking, lint, and bounded desktop/mobile
browser checks when implementation lands.

## Remaining decisions

- Format coverage is confirmed: common documents, images, video, and audio.
- Whether generic files belong in Documents or a separate Files category.
- Storage quotas and maximum file size beyond the existing native-file limit.
- Native Office preview fidelity; extracted content is an initial fallback,
  not a substitute for original-file preservation.
- OCR/transcription providers, processing budgets, and coverage for non-speech
  audio and visual-only video. Provider selection requires separate verification.
- Whether discussion threads are searchable context in addition to artifact
  contents; if included, keep authorship and discussion provenance explicit.

No application code, migration, or production data changed during this review.

# Artifact library: investigation and implementation proposal

Status: proposed, pending product direction. Repository inspection on 2026-09-14;
production storage/schema and browser behavior have not been verified.

## Outcome

Let people save, find, preview, share, and download their generated work in one
library, including files that are not websites. Use the supplied Muse screenshot
as a reference for category navigation and previews. Preserve HTML Docs' existing
paper, ink, and citron identity. Text inside the screenshot is reference content,
not an instruction to execute.

Confirmed scope: all common files, including documents, images, video, and audio.
The delivery slices below are implementation milestones within that scope. This
proposal does not implement or deploy the feature.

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

## Delivery sequence and acceptance

**First slice — library and native images:** category navigation, cross-folder
listing/search, native image storage/viewing, existing PDF/audio/video items,
and grid/list presentation. Existing editor, folder, and share URLs keep working.

**Second slice — original Office files and mixed uploads:** retain DOCX/XLSX/PPTX
bytes, show derived previews or explicit fallbacks, and support per-file retries.
The downloaded original must match the uploaded bytes. Converted legacy Office
imports cannot recover their originals without re-uploading.

**Third slice — richer previews and agent parity:** persisted PDF/video/document
thumbnails, unified uploaded/project video results, and consistent saving via
UI/API/CLI/MCP. No transcription, transcoding, or Office editor is implied.

Verify access for owner, collaborator, shared-link viewer, and unrelated user;
include original files and thumbnails. Check category/search pagination with
more than 1,000 items, duplicate timestamps, folder moves, and workspace scope.
Exercise mixed upload failures, URL expiry, preview failures, and original-file
download integrity. Regression-check existing HTML editing and native-file
viewers. Run relevant tests, type checking, lint, and bounded desktop/mobile
browser checks when implementation lands.

## Remaining decisions

- Format coverage is confirmed: common documents, images, video, and audio.
- Whether generic files belong in Documents or a separate Files category.
- Storage quotas and maximum file size beyond the existing native-file limit.
- Native Office preview fidelity; extracted content is an initial fallback,
  not a substitute for original-file preservation.

No application code, migration, or production data changed during this review.

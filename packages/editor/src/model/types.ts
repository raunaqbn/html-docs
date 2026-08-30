import type { StructuredDocumentProjection } from '../structured/types'

export interface Document {
  id: string
  owner_id: string | null
  title: string
  html_content: string
  visibility: 'private' | 'unlisted' | 'public'
  share_token: string | null
  created_at: string
  updated_at: string
  // Document type: HTML/Markdown-backed editable documents use `html`;
  // native PDF, audio, and video files use their matching viewer.
  type?: 'html' | 'pdf' | 'audio' | 'video'
  // Supabase Storage path for the original PDF file (doc-images bucket).
  // Only set when type='pdf'.
  pdf_storage_path?: string | null
  // Generic private-file metadata for native PDF/audio/video documents.
  // pdf_storage_path remains as a legacy fallback for older PDF rows.
  file_storage_bucket?: string | null
  file_storage_path?: string | null
  file_mime_type?: string | null
  file_size_bytes?: number | null
  original_file_name?: string | null
  // True when the doc was created via createBlankDocument. False/undefined
  // for imported HTML. The editor_engine chooses between the regions and
  // structured blank-document renderers. Optional in the type so old callers
  // don't need to be updated; the DB column has a default of false.
  is_blank?: boolean
  // Rendering/editing engine. Existing and imported documents use `regions`;
  // newly-created blank documents may opt into the structured ProseMirror
  // engine. Optional until scripts/sql/structured_documents.sql is deployed.
  editor_engine?: 'regions' | 'structured'
  // Additive collaboration protocol for region documents. `yjs` changes how
  // eligible region text synchronizes; it does not replace html_content,
  // the Shadow DOM/iframe renderer, region keys, or comment anchors.
  region_sync_engine?: 'legacy' | 'yjs'
  // Exact source artifact captured when HTML is imported or agent-published.
  // The rendered/editable shell remains in html_content.
  source_html_sha256?: string | null
  source_artifact_html?: string | null
  // Monotonic precondition for safe whole-document agent replacement.
  content_revision?: number
  // Hosted-page publishing. Set when the user "Publish"-es the doc;
  // the doc is served at /site/<published_slug>. Both nullable in the
  // DB; published_at is the source-of-truth (null = unpublished).
  // Independent of visibility — see the SQL migration comment for why.
  published_slug?: string | null
  published_at?: string | null
  // When true and the doc is non-private, anyone who can view the
  // share link at /d/<id> also gets edit access (DocumentViewer
  // mounted with isShared=false). Owner-only setter. See
  // scripts/sql/documents_share_can_edit.sql for the rationale.
  share_can_edit?: boolean
  // Persistent instructions for the Docsmith AI chat panel. Injected
  // into every system prompt when chatting about this document.
  knowledge?: string | null
  // When true AND the doc is published, the doc appears on the public
  // Articles feed at /articles. Owner-only setter. See
  // scripts/sql/documents_shared_to_articles.sql.
  shared_to_articles?: boolean
  // Short, unguessable code for the clean share link at /s/<share_code>.
  // Stands in for the doc id + share_token pair. Null until the owner
  // opens the share dialog on a non-private doc. See
  // scripts/sql/documents_share_code.sql.
  share_code?: string | null
  // Multi-tab documents (ported from meta_docs). A tab is a child
  // document linked to its parent: tab switching loads the child through
  // the same editor pipeline, so per-tab regions/comments/versions all
  // work unchanged. `parent_document_id` is null for a top-level (root)
  // document; set to the root's id for each additional tab.
  // `tab_title` labels the tab in the rail (falls back to `title`);
  // `tab_position` orders the rail. See scripts/sql/documents_tabs.sql.
  parent_document_id?: string | null
  tab_title?: string | null
  tab_position?: number | null
  // Google-Drive-style folders. The folder this document lives in, or
  // null for a root ("My Documents") document. Sharing a folder cascades
  // access to its documents (enforced in lib/access/folder-access.ts).
  // See scripts/sql/folders.sql.
  folder_id?: string | null
  // Company workspace boundary. Workspace identity and sharing policy apply
  // whenever this is set.
  workspace_id?: string | null
  // Original script-generated HTML for auto-snapshotted SPA documents.
  // NULL for normal docs. When set, html_content holds the headless-rendered
  // snapshot (with editable regions) and source_html preserves the
  // pre-render source for re-snapshotting. See lib/spa-snapshot.ts and
  // scripts/sql/documents_source_html.sql.
  source_html?: string | null
  // Source format is independent from `type`: Markdown documents still render
  // through the HTML/structured viewer while retaining a saveable .md source.
  source_format?: 'html' | 'markdown'
  source_markdown?: string | null
  markdown_dialect?: 'gfm' | null
}

/** Roles on a folder (and, by cascade, its contents). Mirrors
 *  DocumentCollaborator roles. */
export type FolderRole = 'viewer' | 'commenter' | 'editor' | 'admin'

/**
 * A nestable folder that groups documents (and other folders).
 * `parent_folder_id` is null for a top-level folder. Sharing fields mirror
 * Document. See scripts/sql/folders.sql.
 */
export interface Folder {
  id: string
  owner_id: string | null
  parent_folder_id: string | null
  title: string
  visibility: 'private' | 'unlisted' | 'public'
  share_token: string | null
  share_code: string | null
  share_can_edit: boolean
  created_at: string
  updated_at: string
}

export interface FolderCollaborator {
  id: string
  folder_id: string
  email: string
  user_id: string | null
  role: FolderRole
  created_at: string
}

export interface EditableRegion {
  id: string
  document_id: string
  region_key: string
  content: string
  created_at: string
  updated_at: string
}

export interface DocumentCollaborator {
  id: string
  document_id: string
  user_id: string
  // 'commenter' can view + comment but not edit (ported from meta_docs
  // link roles). Treated as non-editing for access checks.
  role: 'viewer' | 'commenter' | 'editor' | 'admin'
  created_at: string
}

export interface DocumentVersion {
  id: string
  document_id: string
  version_number: number
  html_content: string
  created_by: string | null
  created_at: string
}

export interface DocumentWithRegions extends Document {
  regions: EditableRegion[]
  structured_projection?: StructuredDocumentProjection | null
}

/**
 * A document that was shared with the current user (opened via someone
 * else's share link). Powers the "Shared with me" dashboard section.
 * See scripts/sql/shared_documents.sql.
 */
export interface SharedDocument extends Document {
  /** When the current user last opened this shared doc. */
  last_opened_at: string
}

export interface User {
  id: string
  email: string
  name?: string
}

export interface GenerateAiOptions {
  documentType?: string
  designInspiration?: string
  structure?: string
  audience?: string
}

export interface RefineQuestion {
  id: string
  question: string
}

export interface GenerateAppendixFile {
  name: string
  mimeType?: string
  content: string
}

export interface AppendixFile {
  id: string
  document_id: string
  name: string
  mime_type: string | null
  content: string
  size_bytes: number
  source: 'generation' | 'upload'
  created_by: string | null
  created_at: string
}

export interface TranscriptionSession {
  id: string
  document_id: string
  status: 'recording' | 'paused' | 'stopped' | 'cleaned'
  started_at: string
  stopped_at: string | null
  user_id: string | null
  created_at: string
}

export interface TranscriptionSegment {
  id: string
  session_id: string
  document_id: string
  segment_index: number
  raw_text: string
  region_key: string | null
  created_at: string
}

export interface AccessRequest {
  id: string
  document_id: string
  requester_id: string
  requester_email: string
  requester_name: string | null
  status: 'pending' | 'approved' | 'denied'
  message: string | null
  resolved_by: string | null
  resolved_at: string | null
  created_at: string
}

export interface Notification {
  id: string
  user_id: string
  type: string
  title: string
  body: string | null
  href: string | null
  read: boolean
  metadata: Record<string, unknown> | null
  created_at: string
}

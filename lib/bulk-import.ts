'use client'

import { importDocument } from '@/lib/actions/documents'
import { prepareBulkImport } from '@/lib/actions/bulk-import'
import { attachDocumentAsTab, renameTab } from '@/lib/actions/tabs'

/**
 * Bulk HTML import.
 *
 * Selecting more than one file in an import dialog turns "create a document"
 * into "create a group", and the user picks the shape:
 *
 *   • `tabs`   — one document whose tabs are the files (parent_document_id,
 *                see scripts/sql/documents_tabs.sql)
 *   • `folder` — a named folder holding one document per file (folder_id,
 *                see scripts/sql/folders.sql)
 *
 * Both shapes already exist in the schema, so this is a client-side loop over
 * the single-file server actions rather than a second import pipeline: every
 * file goes through the same parse → regions → Yjs path as a lone upload.
 *
 * The loop deliberately makes one server-action call per file. Batching them
 * into a single call would make every file share one request body budget
 * (`serverActions.bodySizeLimit` in next.config.mjs); per-file calls give each
 * document the full MAX_HTML_IMPORT_BYTES allowance.
 */

/**
 * Largest single document we accept, matched to
 * `serverActions.bodySizeLimit` in next.config.mjs. Enforced here so a too-big
 * file fails in the dialog with a size in the message, rather than as an
 * opaque server-action rejection after the upload.
 */
export const MAX_HTML_IMPORT_BYTES = 35 * 1024 * 1024

/** Files that can ride the bulk path. PDFs and Office docs are excluded: each
 *  needs its own signed upload plus an AI conversion pass, so they stay
 *  one-at-a-time. */
const BULK_FILE_PATTERN = /\.(html?|md|markdown|txt)$/i

export type BulkImportMode = 'tabs' | 'folder'

export interface BulkImportFile {
  fileName: string
  /** Filename without extension — the document title and tab label. */
  title: string
  content: string
  format: 'html' | 'markdown'
}

export interface BulkImportProgress {
  total: number
  completed: number
  /** The file being imported right now, or null between steps. */
  current: string | null
}

export interface BulkImportResult {
  /** Where to send the user: the tab group's root, or the new folder. */
  href: string
  /** Root document id in `tabs` mode — used to stash pendingClaimDocId. */
  documentId: string | null
  imported: number
  /** File names that failed; the rest still landed. */
  failed: string[]
}

export function bulkFileStem(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function isBulkImportable(file: File): boolean {
  return BULK_FILE_PATTERN.test(file.name) || file.type.startsWith('text/')
}

export interface ReadBulkFilesResult {
  files: BulkImportFile[]
  /** Names we refused, with the reason — surfaced in the panel. */
  skipped: Array<{ fileName: string; reason: string }>
}

/**
 * Read a multi-file selection into memory, dropping anything the bulk path
 * can't take. Order follows the user's selection, which is what the tab rail
 * and folder listing will show.
 */
export async function readBulkImportFiles(files: File[]): Promise<ReadBulkFilesResult> {
  const accepted: BulkImportFile[] = []
  const skipped: ReadBulkFilesResult['skipped'] = []

  for (const file of files) {
    if (!isBulkImportable(file)) {
      skipped.push({
        fileName: file.name,
        reason: 'not an HTML, Markdown, or text file — import it on its own',
      })
      continue
    }
    if (file.size > MAX_HTML_IMPORT_BYTES) {
      skipped.push({
        fileName: file.name,
        reason: `${formatBytes(file.size)} exceeds the ${formatBytes(MAX_HTML_IMPORT_BYTES)} limit`,
      })
      continue
    }
    try {
      const content = await file.text()
      if (!content.trim()) {
        skipped.push({ fileName: file.name, reason: 'file is empty' })
        continue
      }
      accepted.push({
        fileName: file.name,
        title: bulkFileStem(file.name),
        content,
        format: /\.(?:md|markdown)$/i.test(file.name) ? 'markdown' : 'html',
      })
    } catch {
      skipped.push({ fileName: file.name, reason: 'could not be read' })
    }
  }

  return { files: accepted, skipped }
}

interface RunBulkImportOptions {
  files: BulkImportFile[]
  mode: BulkImportMode
  /** Required in `folder` mode. */
  folderName?: string
  /** Title for the root document in `tabs` mode; defaults to the first file. */
  documentTitle?: string
  /** Existing folder the dialog was opened in — the new folder nests inside it. */
  folderId?: string | null
  workspaceId?: string | null
  onProgress?: (progress: BulkImportProgress) => void
}

/**
 * Import every file, then group the results. Throws only when nothing could be
 * created (bad mode setup, or every file failed); a partial run returns with
 * `failed` populated so the caller can report it and still open what landed.
 */
export async function runBulkImport({
  files,
  mode,
  folderName,
  documentTitle,
  folderId,
  workspaceId,
  onProgress,
}: RunBulkImportOptions): Promise<BulkImportResult> {
  if (files.length === 0) throw new Error('No importable files were selected.')

  // Pre-flight: create the folder (and confirm the caller may group documents
  // at all) before importing anything, so a rejected setup never strands a
  // half-built group of loose documents.
  const prepared = await prepareBulkImport({
    mode,
    folderName,
    parentFolderId: folderId ?? null,
  })
  if (!prepared.ok) throw new Error(prepared.error)

  const targetFolderId = mode === 'folder' ? prepared.folderId : (folderId ?? null)
  const failed: string[] = []
  let rootId: string | null = null
  let imported = 0

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    onProgress?.({ total: files.length, completed: imported, current: file.fileName })

    try {
      const isRoot = mode === 'tabs' && rootId === null
      const document = await importDocument(
        file.content,
        (isRoot ? documentTitle?.trim() : '') || file.title,
        'upload',
        targetFolderId,
        workspaceId ?? null,
        file.format,
      )

      if (mode === 'tabs') {
        if (isRoot) {
          rootId = document.id
          // Label the root by its own filename so the rail doesn't read
          // "My Deck / two.html / three.html" when the doc was titled.
          await renameTab(document.id, file.title)
        } else {
          const attached = await attachDocumentAsTab(document.id, rootId!, file.title)
          // The document exists either way; only its placement failed. Report
          // it rather than claiming a tab that isn't in the rail.
          if (!attached) {
            failed.push(file.fileName)
            continue
          }
        }
      }
      imported++
    } catch (error) {
      console.error(`[bulk-import] ${file.fileName} failed:`, error)
      failed.push(file.fileName)
    }
  }

  onProgress?.({ total: files.length, completed: imported, current: null })

  if (imported === 0) {
    throw new Error(
      files.length === 1
        ? 'The file could not be imported.'
        : 'None of the files could be imported.',
    )
  }

  return {
    href: mode === 'tabs' && rootId ? `/documents/${rootId}` : `/documents?folder=${targetFolderId}`,
    documentId: mode === 'tabs' ? rootId : null,
    imported,
    failed,
  }
}

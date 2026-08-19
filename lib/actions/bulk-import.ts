'use server'

import { createClient } from '@/lib/supabase/server'
import { createFolder } from '@/lib/actions/folders'

/**
 * Pre-flight for a bulk import (see lib/bulk-import.ts).
 *
 * The client loop creates documents one server action at a time, so the
 * grouping target has to exist — and be permitted — before the first file
 * lands. Doing that check here means a signed-out user or a blank folder name
 * fails with nothing created, instead of leaving a pile of loose documents
 * that were supposed to end up in a folder.
 */

interface PrepareBulkImportInput {
  /** Mirrors BulkImportMode in lib/bulk-import.ts, which owns the client half. */
  mode: 'tabs' | 'folder'
  /** Required in `folder` mode — the folder the documents land in. */
  folderName?: string
  /** Existing folder the import was started from; the new folder nests inside. */
  parentFolderId?: string | null
}

export type PrepareBulkImportResult =
  | { ok: true; folderId: string | null }
  | { ok: false; error: string }

export async function prepareBulkImport({
  mode,
  folderName,
  parentFolderId,
}: PrepareBulkImportInput): Promise<PrepareBulkImportResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Both shapes need an owner: folders are owner-scoped rows, and joining
  // documents into a tab group requires edit access to the root.
  if (!user) {
    return { ok: false, error: 'Sign in to import multiple files at once.' }
  }

  if (mode === 'tabs') {
    return { ok: true, folderId: parentFolderId ?? null }
  }

  const name = folderName?.trim()
  if (!name) {
    return { ok: false, error: 'Name the folder these documents will go in.' }
  }

  try {
    const folder = await createFolder(name, parentFolderId ?? null)
    if (!folder) return { ok: false, error: 'Could not create the folder.' }
    return { ok: true, folderId: folder.id }
  } catch (error) {
    console.error('[bulk-import] prepare error:', error)
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not create the folder.',
    }
  }
}

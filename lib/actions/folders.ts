'use server'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import { isAdmin } from '@/lib/auth/admin'
import { generateShareCode } from '@/lib/share-url'
import { syncDocumentSiteMembershipOps } from '@/lib/site-ops'
import {
  getFolderChain,
  folderRoleForUser,
  isFolderInChain,
} from '@/lib/access/folder-access'
import type {
  Document,
  Folder,
  FolderCollaborator,
  FolderRole,
} from '@/lib/types'

/**
 * Server actions for Google-Drive-style folders (scripts/sql/folders.sql).
 *
 * Folders nest via `parent_folder_id` and cascade sharing to their contents
 * (the cascade itself lives in lib/access/folder-access.ts). Authorization
 * follows the app-wide pattern: RLS is off, so each action resolves the
 * caller and checks ownership / folder-chain membership explicitly.
 */

const FOLDER_COLUMNS =
  'id, owner_id, parent_folder_id, title, visibility, share_token, share_code, share_can_edit, created_at, updated_at'

const DOC_CARD_COLUMNS =
  'id, owner_id, title, visibility, share_token, created_at, updated_at, type, is_blank, source_format, published_slug, published_at, share_can_edit, share_code, folder_id'

export interface FolderContents {
  folder: Folder
  subfolders: Folder[]
  documents: Document[]
}

export interface RootItems {
  folders: Folder[]
  documents: Document[]
}

export interface BreadcrumbCrumb {
  id: string
  title: string
}

/** Resolve the signed-in user, or null. */
async function currentUser() {
  return getCachedUser()
}

/**
 * Resolve the caller's access to a folder. Returns the folder + the
 * caller's effective role (owner/admin, a folder-chain collaborator role,
 * or link visibility), or null if the caller can't reach it.
 */
async function resolveFolderAccess(folderId: string): Promise<
  | {
      folder: Folder
      role: FolderRole | null
      isOwner: boolean
      canView: boolean
      canEdit: boolean
      userId: string | null
    }
  | null
> {
  const user = await currentUser()
  const admin = createAdminClient()

  const { data } = await admin
    .from('folders')
    .select(FOLDER_COLUMNS)
    .eq('id', folderId)
    .maybeSingle()
  if (!data) return null
  const folder = data as Folder

  const isOwner = !!user && folder.owner_id === user.id
  if (isOwner || (user && isAdmin(user))) {
    return { folder, role: 'admin', isOwner, canView: true, canEdit: true, userId: user?.id ?? null }
  }

  // Membership anywhere up the chain (this folder or an ancestor).
  const role = await folderRoleForUser(admin, {
    userId: user?.id,
    email: user?.email,
    folderId,
  })
  const linkOpen = folder.visibility !== 'private'
  const canView = !!role || linkOpen
  const canEdit =
    role === 'editor' || role === 'admin' || (linkOpen && folder.share_can_edit)

  if (!canView) return null
  return { folder, role, isOwner: false, canView, canEdit, userId: user?.id ?? null }
}

// ── CRUD + navigation ──────────────────────────────────────────────────

/** Create a folder, optionally nested under `parentFolderId`. */
export async function createFolder(
  name: string,
  parentFolderId?: string | null,
): Promise<Folder | null> {
  const user = await currentUser()
  if (!user) throw new Error('Must be signed in to create a folder')

  // If nesting, require edit access to the parent.
  if (parentFolderId) {
    const parent = await resolveFolderAccess(parentFolderId)
    if (!parent || !parent.canEdit) {
      throw new Error('No permission to create a folder here')
    }
  }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('folders')
    .insert({
      owner_id: user.id,
      parent_folder_id: parentFolderId ?? null,
      title: name.trim() || 'Untitled folder',
      visibility: 'private',
    })
    .select(FOLDER_COLUMNS)
    .single()

  if (error || !data) {
    console.error('[folders] createFolder error:', error)
    return null
  }
  revalidatePath('/documents')
  return data as Folder
}

/** Root-level items for the dashboard home: the user's root folders and
 *  root documents (folder_id is null). Owner-scoped. */
export async function getRootItems(): Promise<RootItems> {
  const user = await currentUser()
  if (!user) return { folders: [], documents: [] }
  const admin = createAdminClient()

  const [{ data: folders }, { data: documents }] = await Promise.all([
    admin
      .from('folders')
      .select(FOLDER_COLUMNS)
      .eq('owner_id', user.id)
      .is('parent_folder_id', null)
      .order('title', { ascending: true }),
    admin
      .from('documents')
      .select(DOC_CARD_COLUMNS)
      .eq('owner_id', user.id)
      .is('folder_id', null)
      .is('parent_document_id', null)
      .order('updated_at', { ascending: false }),
  ])

  return {
    folders: (folders ?? []) as Folder[],
    documents: (documents ?? []) as unknown as Document[],
  }
}

/**
 * Count of the user's root-level documents — a cheap head-only query (no
 * rows transferred) for the dashboard sidebar's "All Pages" badge, so
 * switching to another tab doesn't pay for fetching all root documents
 * just to display a number.
 */
export async function getRootDocumentsCount(): Promise<number> {
  const user = await currentUser()
  if (!user) return 0
  const admin = createAdminClient()

  const { count, error } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', user.id)
    .is('folder_id', null)
    .is('parent_document_id', null)

  if (error) {
    console.error('[v0] getRootDocumentsCount error:', error)
    return 0
  }
  return count ?? 0
}

/** Contents of a folder (subfolders + documents), access-checked. Returns
 *  null if the caller can't view the folder. */
export async function getFolderContents(
  folderId: string,
): Promise<FolderContents | null> {
  const access = await resolveFolderAccess(folderId)
  if (!access) return null
  const admin = createAdminClient()

  const [{ data: subfolders }, { data: documents }] = await Promise.all([
    admin
      .from('folders')
      .select(FOLDER_COLUMNS)
      .eq('parent_folder_id', folderId)
      .order('title', { ascending: true }),
    admin
      .from('documents')
      .select(DOC_CARD_COLUMNS)
      .eq('folder_id', folderId)
      .is('parent_document_id', null)
      .order('updated_at', { ascending: false }),
  ])

  return {
    folder: access.folder,
    subfolders: (subfolders ?? []) as Folder[],
    documents: (documents ?? []) as unknown as Document[],
  }
}

/** The caller's full folder tree (owned folders), for the sidebar. */
export async function getFolderTree(): Promise<Folder[]> {
  const user = await currentUser()
  if (!user) return []
  const admin = createAdminClient()
  const { data } = await admin
    .from('folders')
    .select(FOLDER_COLUMNS)
    .eq('owner_id', user.id)
    .order('title', { ascending: true })
  return (data ?? []) as Folder[]
}

/** Breadcrumb from root → folder (inclusive), for navigation. */
export async function getBreadcrumb(
  folderId: string,
): Promise<BreadcrumbCrumb[]> {
  const access = await resolveFolderAccess(folderId)
  if (!access) return []
  const admin = createAdminClient()
  const chain = await getFolderChain(admin, folderId)
  // chain is nearest-first; breadcrumb is root-first.
  return chain
    .slice()
    .reverse()
    .map((f) => ({ id: f.id, title: f.title }))
}

/** Rename a folder. Requires edit access. */
export async function renameFolder(
  folderId: string,
  name: string,
): Promise<boolean> {
  const access = await resolveFolderAccess(folderId)
  if (!access || !access.canEdit) return false
  const admin = createAdminClient()
  const { error } = await admin
    .from('folders')
    .update({ title: name.trim() || 'Untitled folder', updated_at: new Date().toISOString() })
    .eq('id', folderId)
  if (error) {
    console.error('[folders] renameFolder error:', error)
    return false
  }
  revalidatePath('/documents')
  return true
}

/**
 * Delete a folder. Owner/admin only. Subfolders cascade (DB FK); the
 * folder's documents are moved back to the root (folder_id → null) rather
 * than deleted — DB ON DELETE SET NULL handles the direct children, but we
 * also null out docs in cascaded subfolders explicitly so nothing is lost.
 */
export async function deleteFolder(folderId: string): Promise<boolean> {
  const access = await resolveFolderAccess(folderId)
  if (!access || !(access.isOwner || access.role === 'admin')) return false
  const admin = createAdminClient()

  // Gather the whole subtree so we can rescue documents from descendants
  // before the cascade deletes those subfolders.
  const subtree = await collectSubtreeIds(admin, folderId)
  if (subtree.length > 0) {
    await admin
      .from('documents')
      .update({ folder_id: null })
      .in('folder_id', subtree)
  }

  const { error } = await admin.from('folders').delete().eq('id', folderId)
  if (error) {
    console.error('[folders] deleteFolder error:', error)
    return false
  }
  revalidatePath('/documents')
  return true
}

/** All folder ids in the subtree rooted at `folderId` (inclusive). */
async function collectSubtreeIds(
  admin: ReturnType<typeof createAdminClient>,
  folderId: string,
): Promise<string[]> {
  const all: string[] = [folderId]
  let frontier = [folderId]
  // Bounded breadth-first walk (guards against pathological depth).
  for (let i = 0; i < 100 && frontier.length > 0; i++) {
    const { data } = await admin
      .from('folders')
      .select('id')
      .in('parent_folder_id', frontier)
    const next = (data ?? []).map((r) => r.id as string)
    if (next.length === 0) break
    all.push(...next)
    frontier = next
  }
  return all
}

/** Move a document into a folder (or to root with folderId=null). */
export async function moveDocumentToFolder(
  documentId: string,
  folderId: string | null,
): Promise<boolean> {
  const user = await currentUser()
  if (!user) return false
  const admin = createAdminClient()

  // Must own (or admin) the document.
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc) return false
  if (doc.owner_id !== user.id && !isAdmin(user)) return false

  // Must have edit access to the destination folder (if any).
  if (folderId) {
    const dest = await resolveFolderAccess(folderId)
    if (!dest || !dest.canEdit) return false
  }

  const { error } = await admin
    .from('documents')
    .update({ folder_id: folderId, updated_at: new Date().toISOString() })
    .eq('id', documentId)
  if (error) {
    console.error('[folders] moveDocumentToFolder error:', error)
    return false
  }
  // Keep the denormalized documents.site_id in step with the folder
  // chain (a doc moving into/out of a published site's tree gains/loses
  // its page membership). Best-effort — the sites table may not be
  // migrated yet.
  try {
    await syncDocumentSiteMembershipOps(admin, documentId)
  } catch (e) {
    console.error('[folders] site membership sync failed:', e)
  }
  revalidatePath('/documents')
  return true
}

/** Move a folder under a new parent (or to root). Rejects cycles. */
export async function moveFolder(
  folderId: string,
  newParentId: string | null,
): Promise<boolean> {
  const access = await resolveFolderAccess(folderId)
  if (!access || !(access.isOwner || access.role === 'admin')) return false
  const admin = createAdminClient()

  if (newParentId) {
    if (newParentId === folderId) return false
    // Cycle guard: can't move a folder into itself or a descendant.
    if (await isFolderInChain(admin, folderId, newParentId)) return false
    const dest = await resolveFolderAccess(newParentId)
    if (!dest || !dest.canEdit) return false
  }

  const { error } = await admin
    .from('folders')
    .update({ parent_folder_id: newParentId, updated_at: new Date().toISOString() })
    .eq('id', folderId)
  if (error) {
    console.error('[folders] moveFolder error:', error)
    return false
  }
  revalidatePath('/documents')
  return true
}

// ── Sharing (mirror lib/actions/collaborators.ts + documents.ts) ────────

/** Owner/admin guard for folder-sharing mutations. */
async function requireFolderManage(folderId: string) {
  const access = await resolveFolderAccess(folderId)
  if (!access || !(access.isOwner || access.role === 'admin')) {
    throw new Error('Not permitted to manage this folder')
  }
  return access
}

export async function getFolderCollaborators(
  folderId: string,
): Promise<FolderCollaborator[]> {
  const access = await resolveFolderAccess(folderId)
  if (!access) return []
  const admin = createAdminClient()
  const { data } = await admin
    .from('folder_collaborators')
    .select('id, folder_id, email, user_id, role, created_at')
    .eq('folder_id', folderId)
  return (data ?? []) as FolderCollaborator[]
}

export async function addFolderCollaborator(
  folderId: string,
  email: string,
  role: FolderRole,
): Promise<{ ok: true; collaborator: FolderCollaborator } | { ok: false; error: string }> {
  const access = await requireFolderManage(folderId)
  const admin = createAdminClient()

  const { data: existing } = await admin
    .from('folder_collaborators')
    .select('id')
    .eq('folder_id', folderId)
    .eq('email', email)
    .maybeSingle()
  if (existing) return { ok: false, error: 'This email is already a collaborator.' }

  const { data, error } = await admin
    .from('folder_collaborators')
    .insert({ folder_id: folderId, email, role, invited_by: access.userId })
    .select('id, folder_id, email, user_id, role, created_at')
    .single()
  if (error || !data) {
    console.error('[folders] addFolderCollaborator error:', error)
    return { ok: false, error: 'Failed to add collaborator.' }
  }
  return { ok: true, collaborator: data as FolderCollaborator }
}

export async function removeFolderCollaborator(
  folderId: string,
  collaboratorId: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireFolderManage(folderId)
  const admin = createAdminClient()
  const { error } = await admin
    .from('folder_collaborators')
    .delete()
    .eq('id', collaboratorId)
    .eq('folder_id', folderId)
  if (error) return { ok: false, error: 'Failed to remove collaborator.' }
  return { ok: true }
}

export async function updateFolderCollaboratorRole(
  folderId: string,
  collaboratorId: string,
  role: FolderRole,
): Promise<{ ok: boolean; error?: string }> {
  await requireFolderManage(folderId)
  const admin = createAdminClient()
  const { error } = await admin
    .from('folder_collaborators')
    .update({ role })
    .eq('id', collaboratorId)
    .eq('folder_id', folderId)
  if (error) return { ok: false, error: 'Failed to update role.' }
  return { ok: true }
}

export async function updateFolderVisibility(
  folderId: string,
  visibility: 'private' | 'unlisted' | 'public',
): Promise<boolean> {
  await requireFolderManage(folderId)
  const admin = createAdminClient()
  const { error } = await admin
    .from('folders')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', folderId)
  if (error) {
    console.error('[folders] updateFolderVisibility error:', error)
    return false
  }
  return true
}

export async function updateFolderShareCanEdit(
  folderId: string,
  canEdit: boolean,
): Promise<boolean> {
  await requireFolderManage(folderId)
  const admin = createAdminClient()
  const { error } = await admin
    .from('folders')
    .update({ share_can_edit: canEdit, updated_at: new Date().toISOString() })
    .eq('id', folderId)
  if (error) return false
  return true
}

/**
 * Ensure a folder has a share_token + share_code (mint on first share),
 * returning them so the UI can build a /f/<code> link. Owner/admin only.
 */
export async function ensureFolderShareCode(
  folderId: string,
): Promise<{ shareToken: string; shareCode: string } | null> {
  await requireFolderManage(folderId)
  const admin = createAdminClient()
  const { data: folder } = await admin
    .from('folders')
    .select('share_token, share_code')
    .eq('id', folderId)
    .maybeSingle()
  if (!folder) return null

  let shareToken = folder.share_token as string | null
  let shareCode = folder.share_code as string | null
  if (!shareToken || !shareCode) {
    shareToken = shareToken || randomUUID().slice(0, 8)
    shareCode = shareCode || generateShareCode()
    const { error } = await admin
      .from('folders')
      .update({ share_token: shareToken, share_code: shareCode })
      .eq('id', folderId)
    if (error) {
      console.error('[folders] ensureFolderShareCode error:', error)
      return null
    }
  }
  return { shareToken, shareCode }
}

/** Get a single folder's metadata (access-checked). */
export async function getFolder(folderId: string): Promise<Folder | null> {
  const access = await resolveFolderAccess(folderId)
  return access?.folder ?? null
}

/**
 * Folders shared with the current user — the "Shared with me" section.
 * Includes folders the user is a collaborator on (by user_id or email),
 * excluding folders they own. Most-recently-updated first.
 */
export async function getSharedWithMeFolders(): Promise<Folder[]> {
  const user = await currentUser()
  if (!user) return []
  const admin = createAdminClient()

  // Folder ids where the user is a collaborator (user_id or email).
  const [{ data: byUser }, { data: byEmail }] = await Promise.all([
    admin.from('folder_collaborators').select('folder_id').eq('user_id', user.id),
    user.email
      ? admin.from('folder_collaborators').select('folder_id').eq('email', user.email)
      : Promise.resolve({ data: [] as { folder_id: string }[] }),
  ])
  const ids = Array.from(
    new Set([
      ...(byUser ?? []).map((r) => r.folder_id as string),
      ...(byEmail ?? []).map((r) => r.folder_id as string),
    ]),
  )
  if (ids.length === 0) return []

  const { data } = await admin
    .from('folders')
    .select(FOLDER_COLUMNS)
    .in('id', ids)
    .order('updated_at', { ascending: false })

  // Drop any the user actually owns (owned folders live in their own tree).
  return ((data ?? []) as Folder[]).filter((f) => f.owner_id !== user.id)
}

/**
 * Folder cascade-access resolver — the single source of truth for
 * "does folder membership grant this user access to a document/folder?".
 *
 * Folders (scripts/sql/folders.sql) share Google-Drive-style: access to a
 * folder cascades to every document and subfolder inside it. Because RLS
 * is disabled app-wide (see CLAUDE.md), that cascade is enforced HERE, in
 * application code, and this module is wired into every access path — the
 * page gates (app/documents/[id], app/d/[id]), the agent API auth
 * (app/api/v1/_auth.ts), and the folder server actions.
 *
 * This is a plain module (NOT 'use server') so it can be imported by both
 * server actions and API route handlers, mirroring app/api/v1/_auth.ts.
 * It always takes an admin Supabase client from the caller.
 */

import type { createAdminClient } from '@/lib/supabase/admin'
import type { Folder, FolderRole } from '@/lib/types'

type AdminClient = ReturnType<typeof createAdminClient>

// Guardrail against runaway or cyclic folder chains. Nesting deeper than
// this is treated as the end of the chain — a folder tree this deep is
// almost certainly a bug (or an attempted cycle), and we must never loop
// forever walking parent_folder_id.
export const MAX_FOLDER_DEPTH = 25

/** Rank roles so we can take the "highest" across a folder chain. */
const ROLE_RANK: Record<FolderRole, number> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  admin: 4,
}

function higherRole(a: FolderRole | null, b: FolderRole | null): FolderRole | null {
  if (!a) return b
  if (!b) return a
  return ROLE_RANK[a] >= ROLE_RANK[b] ? a : b
}

const FOLDER_COLUMNS =
  'id, owner_id, parent_folder_id, title, visibility, share_token, share_code, share_can_edit, created_at, updated_at'

/**
 * Walk a folder's ancestry to the root, nearest-first (the folder itself
 * is element 0). Bounded by MAX_FOLDER_DEPTH and by a visited-set so a
 * corrupt cycle can never loop. Returns [] for a null/unknown folder.
 */
export async function getFolderChain(
  admin: AdminClient,
  folderId: string | null | undefined,
): Promise<Folder[]> {
  const chain: Folder[] = []
  const seen = new Set<string>()
  let currentId: string | null = folderId ?? null

  for (let depth = 0; currentId && depth < MAX_FOLDER_DEPTH; depth++) {
    if (seen.has(currentId)) break // cycle guard
    seen.add(currentId)

    const { data } = await admin
      .from('folders')
      .select(FOLDER_COLUMNS)
      .eq('id', currentId)
      .maybeSingle()

    if (!data) break
    const folder = data as Folder
    chain.push(folder)
    currentId = folder.parent_folder_id
  }

  return chain
}

/**
 * The highest role a user has anywhere in a folder chain: `admin` if they
 * own any ancestor folder, otherwise the best `folder_collaborators` role
 * (matched by user_id, then email) across all ancestors. Returns null if
 * the user has no membership anywhere in the chain.
 *
 * Pass a pre-resolved `chain` to avoid re-walking; otherwise pass a
 * folderId to walk from.
 */
export async function folderRoleForUser(
  admin: AdminClient,
  opts: {
    userId?: string | null
    email?: string | null
    folderId?: string | null
    chain?: Folder[]
  },
): Promise<FolderRole | null> {
  const { userId, email } = opts
  if (!userId && !email) return null

  const chain = opts.chain ?? (await getFolderChain(admin, opts.folderId))
  if (chain.length === 0) return null

  // Owner of any ancestor → admin over the whole subtree.
  if (userId && chain.some((f) => f.owner_id === userId)) return 'admin'

  const folderIds = chain.map((f) => f.id)

  // Collaborator grant on any ancestor (user_id match, then email match).
  let best: FolderRole | null = null

  if (userId) {
    const { data } = await admin
      .from('folder_collaborators')
      .select('role')
      .in('folder_id', folderIds)
      .eq('user_id', userId)
    for (const row of data ?? []) best = higherRole(best, row.role as FolderRole)
  }

  if (email) {
    const { data } = await admin
      .from('folder_collaborators')
      .select('role')
      .in('folder_id', folderIds)
      .eq('email', email)
    for (const row of data ?? []) best = higherRole(best, row.role as FolderRole)
  }

  return best
}

/**
 * Whether a folder chain grants LINK access (visibility + token), mirroring
 * the document share posture: any non-private ancestor grants view; edit
 * additionally requires that ancestor's `share_can_edit`. A token/code only
 * counts when it matches an ancestor's share_token/share_code.
 */
export function folderChainGrantsLinkAccess(
  chain: Folder[],
  token?: string | null,
): { canView: boolean; canEdit: boolean } {
  let canView = false
  let canEdit = false

  for (const f of chain) {
    const tokenMatches =
      !!token && (token === f.share_token || token === f.share_code)
    const linkOpen = f.visibility !== 'private'
    // View is granted by a non-private ancestor, or by presenting a
    // matching token for that ancestor.
    if (linkOpen || tokenMatches) {
      canView = true
      if (f.share_can_edit && (linkOpen || tokenMatches)) canEdit = true
    }
  }

  return { canView, canEdit }
}

export interface EffectiveAccess {
  canView: boolean
  canEdit: boolean
  /** The role granted via folder membership, if any (null for link-only). */
  folderRole: FolderRole | null
}

/**
 * Resolve a user's effective access to a document THROUGH ITS FOLDER CHAIN
 * only (doc-level ownership / collaborators / visibility are checked by the
 * existing callers — this is the additive cascade layer they OR in).
 *
 * `canEdit` is true when the folder role is editor/admin, or link editing
 * is enabled on an ancestor. Returns all-false when the doc has no folder
 * or the user has no path to it.
 */
export async function effectiveFolderAccessForDoc(
  admin: AdminClient,
  doc: { folder_id?: string | null },
  viewer: { userId?: string | null; email?: string | null; token?: string | null },
): Promise<EffectiveAccess> {
  if (!doc.folder_id) {
    return { canView: false, canEdit: false, folderRole: null }
  }

  const chain = await getFolderChain(admin, doc.folder_id)
  if (chain.length === 0) {
    return { canView: false, canEdit: false, folderRole: null }
  }

  const role = await folderRoleForUser(admin, {
    userId: viewer.userId,
    email: viewer.email,
    chain,
  })
  const link = folderChainGrantsLinkAccess(chain, viewer.token)

  const roleCanEdit = role === 'editor' || role === 'admin'
  return {
    canView: !!role || link.canView,
    canEdit: roleCanEdit || link.canEdit,
    folderRole: role,
  }
}

/**
 * True when `candidateAncestorId` is `folderId` itself or any ancestor of
 * it. Used by moveFolder to reject creating a cycle (you can't move a
 * folder into itself or one of its own descendants).
 */
export async function isFolderInChain(
  admin: AdminClient,
  folderId: string,
  candidateAncestorId: string | null | undefined,
): Promise<boolean> {
  if (!candidateAncestorId) return false
  const chain = await getFolderChain(admin, candidateAncestorId)
  return chain.some((f) => f.id === folderId)
}

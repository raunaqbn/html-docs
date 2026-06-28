'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'

/**
 * Per-document view tracking. Ported from meta_docs and adapted to
 * Supabase.
 *
 *  - recordDocumentView: counts a view (first open of a doc by a viewer,
 *    then increments on subsequent opens).
 *  - getDocumentViewStats: owner-facing lifetime stats (total views +
 *    unique viewers).
 *
 * Authorization: every entry point resolves the caller and their access
 * to the doc (RLS is disabled in this app, so each action enforces access
 * itself). A caller who can't view the doc can neither write a view row
 * nor read its stats — closing the IDOR where any signed-in user could
 * probe a private doc's readership by id.
 *
 * Backs the same `document_views` table the presence layer reads.
 */

export interface DocumentViewStats {
  totalViews: number
  uniqueViewers: number
}

/** Caller's display label: client-supplied (capped) falling back to the
 *  server-resolved email so a missing/oversized value is harmless. */
function viewerLabel(
  displayName: string | undefined,
  email: string | null,
  id: string,
): string {
  return (
    (typeof displayName === 'string' && displayName.trim().slice(0, 255)) ||
    email ||
    id
  )
}

/** Resolve the caller + whether they may view the document. */
async function getViewAccess(documentId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { canView: false as const }

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id, visibility')
    .eq('id', documentId)
    .single()
  if (!doc) return { canView: false as const }

  const isOwner = doc.owner_id === user.id
  if (isAdmin(user) || isOwner || doc.visibility !== 'private') {
    return { canView: true as const, admin, user, isOwner }
  }

  // Private doc: collaborators may view.
  const { data: collab } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (collab) return { canView: true as const, admin, user, isOwner }

  return { canView: false as const }
}

/**
 * Record or refresh the current user's view of a document. First call
 * inserts (count 1); subsequent calls bump `last_viewed_at` and increment
 * `view_count`. No-ops unless the caller can view the doc.
 */
export async function recordDocumentView(
  documentId: string,
  displayName?: string,
): Promise<void> {
  if (!documentId) return
  const access = await getViewAccess(documentId)
  if (!access.canView) return

  const { admin, user } = access
  const email = user.email ?? null
  const name = viewerLabel(
    displayName ?? user.user_metadata?.display_name,
    email,
    user.id,
  )

  // Upsert: insert on first view, otherwise bump count + recency.
  const { data: existing } = await admin
    .from('document_views')
    .select('id, view_count')
    .eq('document_id', documentId)
    .eq('viewer_id', user.id)
    .maybeSingle()

  if (existing) {
    await admin
      .from('document_views')
      .update({
        view_count: (existing.view_count ?? 0) + 1,
        last_viewed_at: new Date().toISOString(),
        viewer_name: name,
        viewer_email: email,
      })
      .eq('id', existing.id)
  } else {
    await admin.from('document_views').insert({
      document_id: documentId,
      viewer_id: user.id,
      viewer_name: name,
      viewer_email: email,
      view_count: 1,
    })
  }
}

/**
 * Lifetime view stats for a document: total views (sum of per-viewer
 * counts) and unique viewers. Returns zeros for callers who can't view
 * the doc.
 */
export async function getDocumentViewStats(
  documentId: string,
): Promise<DocumentViewStats> {
  if (!documentId) return { totalViews: 0, uniqueViewers: 0 }
  const access = await getViewAccess(documentId)
  if (!access.canView) return { totalViews: 0, uniqueViewers: 0 }
  const { admin } = access

  const { data: rows } = await admin
    .from('document_views')
    .select('view_count')
    .eq('document_id', documentId)

  if (!rows) return { totalViews: 0, uniqueViewers: 0 }
  const totalViews = rows.reduce(
    (sum, r) => sum + (Number(r.view_count) || 0),
    0,
  )
  return { totalViews, uniqueViewers: rows.length }
}

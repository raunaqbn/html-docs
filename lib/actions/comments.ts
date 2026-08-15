'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'

// The comment shape, row type, and row-mapping live in a plain module so
// the API-path comment ops can share them without importing this
// 'use server' file. Re-exported here so existing importers
// (`@/lib/actions/comments`) keep working unchanged.
import type { Comment, DbCommentRow } from '@/lib/comment-shape'
import { rowToComment, buildCommentTree } from '@/lib/comment-shape'
import { notifyCommentActivity } from '@/lib/actions/mentions'
import { resolveServerActionDocumentAccess } from '@/lib/access/server-action-document-access'

export type { Comment } from '@/lib/comment-shape'

/**
 * Get all comments for a document, structured as a tree.
 *
 * Re-authorizes the remotely callable server action, then uses the admin
 * client for the tree and author-profile joins. Writes keep using the
 * user-session client so RLS preserves author identity.
 */
export async function getDocumentComments(documentId: string): Promise<Comment[]> {
  const authorization = await resolveServerActionDocumentAccess(documentId)
  if (!authorization.access.canView) return []
  const { admin } = authorization

  const { data: comments, error } = await admin
    .from('document_comments')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: true })

  if (error || !comments) {
    console.error('[v0] Get comments error:', error)
    return []
  }

  // Resolve display names for any logged-in authors.
  const userIds = Array.from(
    new Set((comments as DbCommentRow[]).map((c) => c.user_id).filter(Boolean)),
  ) as string[]

  let userMap: Record<string, { name: string; email: string }> = {}
  if (userIds.length > 0) {
    const { data: users } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', userIds)

    if (users) {
      userMap = users.reduce(
        (acc, u: { id: string; display_name: string | null; email: string | null }) => {
          acc[u.id] = {
            name: u.display_name || u.email?.split('@')[0] || 'Unknown',
            email: u.email || '',
          }
          return acc
        },
        {} as Record<string, { name: string; email: string }>,
      )
    }
  }

  return buildCommentTree(comments as DbCommentRow[], userMap)
}

/**
 * Get comments for a specific region
 */
export async function getRegionComments(
  documentId: string,
  regionKey: string,
): Promise<Comment[]> {
  const allComments = await getDocumentComments(documentId)
  return allComments.filter((c) => c.region_key === regionKey)
}

export type CreateCommentResult =
  | { ok: true; comment: Comment }
  | { ok: false; error: string }

/**
 * Create a new comment. Returns `{ ok: true, comment }` on success or
 * `{ ok: false, error }` so the UI can surface the actual reason instead of
 * silently rendering nothing.
 */
export async function createComment(
  documentId: string,
  regionKey: string,
  content: string,
  parentId?: string,
  selectedText?: string,
  anchorOffset?: number,
  structuredRange?: { from: number; to: number },
): Promise<CreateCommentResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Email signup stores it under `display_name`; Google OAuth populates
  // `full_name` (and `name`) from the Google profile. Check both.
  const meta = user?.user_metadata as Record<string, unknown> | undefined
  const displayName =
    (meta?.display_name as string | undefined) ||
    (meta?.full_name as string | undefined) ||
    (meta?.name as string | undefined) ||
    user?.email?.split('@')[0] ||
    null

  // Build the insert payload. anchor_offset is only included when the
  // caller provided one — keeps the column optional so deployments that
  // haven't run scripts/sql/comments_anchor_offset.sql yet don't break
  // (PostgREST will reject an INSERT mentioning an unknown column).
  const insertRow: Record<string, unknown> = {
    document_id: documentId,
    region_key: regionKey,
    parent_id: parentId || null,
    user_id: user?.id ?? null,
    user_name: displayName,
    content,
    selected_text: selectedText || null,
  }
  if (typeof anchorOffset === 'number') {
    insertRow.anchor_offset = anchorOffset
  }

  const admin = createAdminClient()
  const { data: document } = await admin
    .from('documents')
    .select('editor_engine')
    .eq('id', documentId)
    .maybeSingle()
  if (document?.editor_engine === 'structured') {
    insertRow.structured_node_id = regionKey
    insertRow.structured_anchor = {
      nodeId: regionKey,
      selectedText: selectedText || null,
      from: structuredRange?.from,
      to: structuredRange?.to,
      detached: false,
    }
  }

  let { data: newComment, error } = await supabase
    .from('document_comments')
    .insert(insertRow)
    .select('*')
    .single()

  // Graceful degradation if the column doesn't exist yet on the deployed
  // schema: retry without anchor_offset so the comment still saves.
  if (
    error &&
    typeof anchorOffset === 'number' &&
    /anchor_offset/i.test(error.message || '')
  ) {
    console.warn(
      '[v0] anchor_offset column missing — retrying without it. Run scripts/sql/comments_anchor_offset.sql.',
    )
    delete insertRow.anchor_offset
    ;({ data: newComment, error } = await supabase
      .from('document_comments')
      .insert(insertRow)
      .select('*')
      .single())
  }

  if (error || !newComment) {
    console.error('[v0] Create comment error:', error)
    return {
      ok: false,
      error: error?.message || 'Failed to create comment',
    }
  }

  // Revalidate both routes a document can be viewed at — the authenticated
  // editor (`/documents/[id]`) and the shared/public viewer (`/d/[id]`).
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)

  // Notify @-mentioned people, and (for a reply) the thread's participants.
  // Best-effort + fire-and-forget so it never blocks or fails the comment write.
  void notifyCommentActivity({
    documentId,
    commentId: (newComment as DbCommentRow).id,
    content,
    parentId: parentId || null,
    authorId: user?.id ?? null,
    authorName: displayName,
  })

  const userMap: Record<string, { name: string; email: string }> = {}
  if (user?.id) {
    userMap[user.id] = {
      name: displayName || 'Anonymous',
      email: user.email || '',
    }
  }

  return {
    ok: true,
    comment: rowToComment(newComment as DbCommentRow, userMap),
  }
}

/**
 * Update a comment (only the original author can edit).
 */
export async function updateComment(
  commentId: string,
  content: string,
): Promise<boolean> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return false

  const { error } = await supabase
    .from('document_comments')
    .update({ content, updated_at: new Date().toISOString() })
    .eq('id', commentId)
    .eq('user_id', user.id)

  return !error
}

/**
 * Delete a comment (only the original author can delete).
 */
export async function deleteComment(commentId: string): Promise<boolean> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return false

  const { error } = await supabase
    .from('document_comments')
    .delete()
    .eq('id', commentId)
    .eq('user_id', user.id)

  return !error
}

/**
 * Resolve or unresolve a comment thread.
 *
 * An explicit server-action authorization check allows document editors and
 * managers to resolve any comment, mirroring collaborative document tools.
 */
export async function toggleCommentResolved(commentId: string): Promise<boolean> {
  const admin = createAdminClient()

  const { data: comment } = await admin
    .from('document_comments')
    .select('document_id, resolved')
    .eq('id', commentId)
    .single()

  if (!comment) return false
  const authorization = await resolveServerActionDocumentAccess(
    comment.document_id,
  )
  if (!authorization.access.canEdit) return false

  const { error } = await authorization.admin
    .from('document_comments')
    .update({
      resolved: !comment.resolved,
      updated_at: new Date().toISOString(),
    })
    .eq('id', commentId)

  return !error
}

/**
 * Get comment count by region for a document (root comments only).
 */
export async function getCommentCountsByRegion(
  documentId: string,
): Promise<Record<string, number>> {
  const authorization = await resolveServerActionDocumentAccess(documentId)
  if (!authorization.access.canView) return {}
  const { admin } = authorization

  const { data: comments, error } = await admin
    .from('document_comments')
    .select('region_key')
    .eq('document_id', documentId)
    .is('parent_id', null)

  if (error || !comments) {
    return {}
  }

  return comments.reduce(
    (acc, row: { region_key: string | null }) => {
      if (!row.region_key) return acc
      acc[row.region_key] = (acc[row.region_key] || 0) + 1
      return acc
    },
    {} as Record<string, number>,
  )
}

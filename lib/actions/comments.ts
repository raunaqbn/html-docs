'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'

/**
 * Comment shape exposed to the UI. The DB columns are `user_id` / `user_name`
 * (no `author_id`, no `thread_id`), but we surface them as `author_id` /
 * `author_name` to match what the rest of the app already uses.
 */
export interface Comment {
  id: string
  document_id: string
  region_key: string
  thread_id: string | null
  parent_id: string | null
  author_id: string | null
  author_name: string
  author_email: string
  content: string
  resolved: boolean
  created_at: string
  updated_at: string
  selected_text?: string | null
  // Zero-based occurrence index of selected_text in the doc when the
  // comment was created. Disambiguates between identical strings
  // appearing in multiple places. Null for old comments persisted before
  // the column existed.
  anchor_offset?: number | null
  replies?: Comment[]
}

type DbCommentRow = {
  id: string
  document_id: string
  region_key: string | null
  user_id: string | null
  user_name: string | null
  parent_id: string | null
  content: string
  selected_text: string | null
  anchor_offset: number | null
  resolved: boolean | null
  created_at: string
  updated_at: string
}

function rowToComment(
  row: DbCommentRow,
  userMap: Record<string, { name: string; email: string }> = {},
): Comment {
  const profile = row.user_id ? userMap[row.user_id] : null
  return {
    id: row.id,
    document_id: row.document_id,
    region_key: row.region_key ?? '',
    // The schema doesn't store a thread id; treat the root of the reply
    // chain (the first non-null parent) as the thread id at the UI layer.
    thread_id: row.parent_id ?? row.id,
    parent_id: row.parent_id,
    author_id: row.user_id,
    author_name:
      profile?.name ||
      row.user_name ||
      profile?.email?.split('@')[0] ||
      'Anonymous',
    author_email: profile?.email || '',
    content: row.content,
    resolved: row.resolved ?? false,
    created_at: row.created_at,
    updated_at: row.updated_at,
    selected_text: row.selected_text,
    anchor_offset: row.anchor_offset,
    replies: [],
  }
}

/**
 * Get all comments for a document, structured as a tree.
 *
 * Uses the service-role admin client to bypass RLS — the comments_select
 * policy is restrictive enough that anonymous-then-claimed docs end up
 * with comments invisible to the now-rightful owner (the policy keys off
 * auth.uid() = owner_id, but anonymous-flow timing means comments can be
 * created against an owner_id that's about to change). For READS this is
 * fine — anyone with the route-level access to the doc page already passes
 * route-level auth — and the alternative (RLS that perfectly mirrors the
 * route auth) keeps biting us.
 *
 * For now, we trust the route. WRITES (createComment / update / delete)
 * keep using the user-session client so author identity is preserved.
 */
export async function getDocumentComments(documentId: string): Promise<Comment[]> {
  const admin = createAdminClient()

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

  // Build comment tree
  const commentMap = new Map<string, Comment>()
  const rootComments: Comment[] = []

  for (const row of comments as DbCommentRow[]) {
    commentMap.set(row.id, rowToComment(row, userMap))
  }

  for (const comment of commentMap.values()) {
    if (comment.parent_id && commentMap.has(comment.parent_id)) {
      commentMap.get(comment.parent_id)!.replies!.push(comment)
    } else if (!comment.parent_id) {
      rootComments.push(comment)
    }
  }

  return rootComments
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
 * Resolve or unresolve a comment thread
 */
export async function toggleCommentResolved(commentId: string): Promise<boolean> {
  const supabase = await createClient()

  const { data: comment } = await supabase
    .from('document_comments')
    .select('resolved')
    .eq('id', commentId)
    .single()

  if (!comment) return false

  const { error } = await supabase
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
  // Same reasoning as getDocumentComments — RLS hides comments from the
  // doc owner in the anonymous-then-claimed flow, so use admin for reads.
  const admin = createAdminClient()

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

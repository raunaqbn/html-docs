/**
 * Comment operations for the v1 collaboration API.
 *
 * A plain module — NOT 'use server' — mirroring lib/document-api-ops.ts.
 * Everything here runs with the Supabase admin client and does NO
 * per-user auth check; the API routes that import it run `resolveDocAuth`
 * first. The session-gated equivalents live in lib/actions/comments.ts;
 * those cannot serve API callers because they require a logged-in user.
 *
 * Row mapping / tree building is shared via lib/comment-shape.ts.
 */

import { reviewEvent } from '@/lib/review-events'
import { idBatches, mapBounded, readPages } from './db-pages'
import type { createAdminClient } from '@/lib/supabase/admin'
import type { Comment, DbCommentRow } from '@/lib/comment-shape'
import { buildCommentTree, rowToComment } from '@/lib/comment-shape'
import { insertRowWithFallback } from '@/lib/db-insert-fallback'

type AdminClient = ReturnType<typeof createAdminClient>

/** Identity attributed to a comment created through the API. */
export interface ApiCommentAuthor {
  /** Display name — an agent name, or the account's own name for user actors. */
  name: string
  /** Credential owner's user id, or null (doc-token mode). */
  userId: string | null
  /** 'user' = human persona (device session): the comment is authored as
   *  the account itself, not rendered as an agent. Defaults to 'agent'. */
  type?: 'agent' | 'user'
}

export interface ListCommentsOptions {
  /** Filter root threads by resolved state. Omit / 'all' for everything. */
  resolved?: 'true' | 'false' | 'all'
  /** Restrict to comments anchored to one region. */
  regionKey?: string
}

const MAX_SELECTED_TEXT_LEN = 2000

/** Resolve display names for the human authors among a set of rows. */
async function buildUserMap(
  admin: AdminClient,
  rows: DbCommentRow[],
): Promise<Record<string, { name: string; email: string }>> {
  const userIds = Array.from(
    new Set(rows.map((r) => r.user_id).filter(Boolean)),
  ) as string[]
  if (userIds.length === 0) return {}

  const users = (await mapBounded(idBatches(userIds), 3, async ids => {
    const { data } = await admin.from('users').select('id, display_name, email').in('id', ids)
    return data ?? []
  })).flat()

  return users.reduce(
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

/**
 * List a document's comments as a tree of root threads (each with nested
 * `replies`). `resolved` filters root threads; `regionKey` restricts to
 * one region.
 */
export async function listCommentsAdmin(
  admin: AdminClient,
  documentId: string,
  opts: ListCommentsOptions = {},
): Promise<Comment[]> {
  // Keep replies even when they lack the root's region_key/resolved flag.
  const rows = await readPages<DbCommentRow>((from, to) => admin
    .from('document_comments')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at')
    .order('id')
    .range(from, to))
  const userMap = await buildUserMap(admin, rows)
  let roots = buildCommentTree(rows, userMap)

  if (opts.regionKey) {
    roots = roots.filter((c) => c.region_key === opts.regionKey)
  }
  if (opts.resolved === 'true') {
    roots = roots.filter((c) => c.resolved)
  } else if (opts.resolved === 'false') {
    roots = roots.filter((c) => !c.resolved)
  }
  return roots
}

/** Fetch a single comment row (raw) — used by routes for permission checks. */
export async function getCommentRowAdmin(
  admin: AdminClient,
  commentId: string,
): Promise<DbCommentRow | null> {
  const { data } = await admin
    .from('document_comments')
    .select('*')
    .eq('id', commentId)
    .maybeSingle()
  return (data as DbCommentRow) ?? null
}

export type CreateCommentInput = {
  content: string
  regionKey?: string | null
  parentId?: string | null
  selectedText?: string | null
  anchorOffset?: number | null
  structuredNodeId?: string | null
  structuredRange?: { from: number; to: number } | null
}

/**
 * Create a comment through the API. Agent actors are marked
 * `author_type: 'agent'` so the comment panel renders them distinctly;
 * user actors (device sessions) are recorded as ordinary human comments
 * by the account itself. Callers must already have validated that
 * `regionKey` / `parentId` belong to the doc.
 */
export async function createCommentAdmin(
  admin: AdminClient,
  documentId: string,
  input: CreateCommentInput,
  author: ApiCommentAuthor,
): Promise<Comment | null> {
  const isUserActor = author.type === 'user'
  const insertRow: Record<string, unknown> = {
    document_id: documentId,
    region_key: input.regionKey || null,
    parent_id: input.parentId || null,
    user_id: author.userId,
    user_name: author.name,
    content: input.content,
    selected_text: input.selectedText
      ? input.selectedText.slice(0, MAX_SELECTED_TEXT_LEN)
      : null,
    author_type: isUserActor ? 'human' : 'agent',
    agent_name: isUserActor ? null : author.name,
  }
  if (typeof input.anchorOffset === 'number') {
    insertRow.anchor_offset = input.anchorOffset
  }
  if (input.structuredNodeId) {
    insertRow.structured_node_id = input.structuredNodeId
    insertRow.structured_anchor = {
      nodeId: input.structuredNodeId,
      selectedText: input.selectedText || null,
      from: input.structuredRange?.from,
      to: input.structuredRange?.to,
      detached: false,
    }
  }

  // anchor_offset / author_type / agent_name are added by later
  // migrations; if a deployment hasn't run one yet, drop that column and
  // still post the comment rather than failing the request.
  const { data, error, droppedColumns } = await insertRowWithFallback<DbCommentRow>(
    admin,
    'document_comments',
    insertRow,
    [
      'anchor_offset',
      'author_type',
      'agent_name',
      'structured_node_id',
      'structured_anchor',
    ],
  )
  if (droppedColumns.length > 0) {
    console.warn(
      `[comments-api-ops] document_comments is missing column(s): ${droppedColumns.join(', ')} — ` +
        'comment saved without them. Run the pending scripts/sql migration.',
    )
  }
  if (error || !data) {
    console.error('[comments-api-ops] create error:', error)
    return null
  }
  reviewEvent('document_commented')
  return rowToComment(data)
}

/** Update a comment's content. */
export async function updateCommentAdmin(
  admin: AdminClient,
  commentId: string,
  content: string,
): Promise<boolean> {
  const { error } = await admin
    .from('document_comments')
    .update({ content, updated_at: new Date().toISOString() })
    .eq('id', commentId)
  return !error
}

/** Delete a comment (and, via parent_id FK behavior, leave replies orphaned —
 * callers should delete replies first or accept the orphaning). */
export async function deleteCommentAdmin(
  admin: AdminClient,
  commentId: string,
): Promise<boolean> {
  const { error } = await admin
    .from('document_comments')
    .delete()
    .eq('id', commentId)
  return !error
}

/** Set a comment's resolved state. Idempotent. */
export async function setCommentResolvedAdmin(
  admin: AdminClient,
  commentId: string,
  resolved: boolean,
): Promise<boolean> {
  const { error } = await admin
    .from('document_comments')
    .update({ resolved, updated_at: new Date().toISOString() })
    .eq('id', commentId)
  return !error
}

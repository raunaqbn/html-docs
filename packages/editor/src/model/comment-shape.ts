/**
 * Comment shape + row-mapping shared between the session-gated comment
 * actions (lib/actions/comments.ts) and the API-path comment ops
 * (lib/comments-api-ops.ts).
 *
 * A plain module — no auth, no DB access — so both a 'use server' module
 * and a plain module can import it without turning these helpers into
 * RPC endpoints.
 */

/**
 * Comment shape exposed to the UI. The DB columns are `user_id` /
 * `user_name`, surfaced as `author_id` / `author_name` to match what the
 * rest of the app already uses.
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
  /**
   * Zero-based occurrence index of selected_text in the doc when the
   * comment was created. Disambiguates identical strings in multiple
   * places. Null for comments created before the column existed.
   */
  anchor_offset?: number | null
  structured_node_id?: string | null
  structured_anchor?: {
    nodeId?: string
    selectedText?: string | null
    from?: number
    to?: number
    detached?: boolean
  } | null
  /** 'human' (a person) or 'agent' (an AI agent acting via the API). */
  author_type: 'human' | 'agent'
  /** The agent's display name when author_type === 'agent'. */
  agent_name: string | null
  replies?: Comment[]
}

export type DbCommentRow = {
  id: string
  document_id: string
  region_key: string | null
  user_id: string | null
  user_name: string | null
  parent_id: string | null
  content: string
  selected_text: string | null
  anchor_offset: number | null
  structured_node_id?: string | null
  structured_anchor?: {
    nodeId?: string
    selectedText?: string | null
    from?: number
    to?: number
    detached?: boolean
  } | null
  resolved: boolean | null
  author_type: string | null
  agent_name: string | null
  created_at: string
  updated_at: string
}

export function rowToComment(
  row: DbCommentRow,
  userMap: Record<string, { name: string; email: string }> = {},
): Comment {
  const profile = row.user_id ? userMap[row.user_id] : null
  const authorType: 'human' | 'agent' = row.author_type === 'agent' ? 'agent' : 'human'
  return {
    id: row.id,
    document_id: row.document_id,
    region_key: row.region_key ?? '',
    // The schema has no thread id; treat the root of the reply chain
    // (the first non-null parent) as the thread id at the UI layer.
    thread_id: row.parent_id ?? row.id,
    parent_id: row.parent_id,
    author_id: row.user_id,
    author_name:
      (authorType === 'agent' ? row.agent_name : null) ||
      profile?.name ||
      row.user_name ||
      profile?.email?.split('@')[0] ||
      (authorType === 'agent' ? 'Agent' : 'Anonymous'),
    author_email: profile?.email || '',
    content: row.content,
    resolved: row.resolved ?? false,
    created_at: row.created_at,
    updated_at: row.updated_at,
    selected_text: row.selected_text,
    anchor_offset: row.anchor_offset,
    structured_node_id: row.structured_node_id ?? null,
    structured_anchor: row.structured_anchor ?? null,
    author_type: authorType,
    agent_name: row.agent_name,
    replies: [],
  }
}

/**
 * Build a tree of root comments (each with nested `replies`) from a flat
 * list of DB rows. Rows should be ordered oldest-first so replies append
 * in chronological order.
 */
export function buildCommentTree(
  rows: DbCommentRow[],
  userMap: Record<string, { name: string; email: string }> = {},
): Comment[] {
  const commentMap = new Map<string, Comment>()
  const roots: Comment[] = []

  for (const row of rows) {
    commentMap.set(row.id, rowToComment(row, userMap))
  }
  for (const comment of commentMap.values()) {
    if (comment.parent_id && commentMap.has(comment.parent_id)) {
      commentMap.get(comment.parent_id)!.replies!.push(comment)
    } else if (!comment.parent_id) {
      roots.push(comment)
    }
  }
  return roots
}

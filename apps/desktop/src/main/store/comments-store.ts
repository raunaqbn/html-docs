/**
 * Local comments: flat DbCommentRow[] per doc at
 * .htmldocs/comments/<docId>.json — same row shape as the web DB, so the
 * shared buildCommentTree derivation works unchanged and rows could sync
 * to the cloud later without translation.
 */

import { promises as fs } from 'node:fs'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import type { DbCommentRow } from '@html-docs/editor/model/comment-shape'

export interface NewCommentInput {
  regionKey: string
  content: string
  parentId?: string | null
  selectedText?: string | null
  anchorOffset?: number | null
  authorName?: string
  authorType?: 'human' | 'agent'
  agentName?: string | null
}

function commentsPath(vaultRoot: string, docId: string): string {
  return path.join(vaultRoot, '.htmldocs', 'comments', `${encodeURIComponent(docId)}.json`)
}

export async function listComments(vaultRoot: string, docId: string): Promise<DbCommentRow[]> {
  try {
    const rows: DbCommentRow[] = JSON.parse(
      await fs.readFile(commentsPath(vaultRoot, docId), 'utf8'),
    )
    return rows.sort((a, b) => a.created_at.localeCompare(b.created_at))
  } catch {
    return []
  }
}

async function writeAll(vaultRoot: string, docId: string, rows: DbCommentRow[]): Promise<void> {
  const file = commentsPath(vaultRoot, docId)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(rows, null, 2), 'utf8')
}

export async function createComment(
  vaultRoot: string,
  docId: string,
  input: NewCommentInput,
): Promise<DbCommentRow> {
  const rows = await listComments(vaultRoot, docId)
  const now = new Date().toISOString()
  const row: DbCommentRow = {
    id: randomUUID(),
    document_id: docId,
    region_key: input.regionKey,
    user_id: null,
    user_name: input.authorName ?? 'You',
    parent_id: input.parentId ?? null,
    content: input.content,
    selected_text: input.selectedText ?? null,
    anchor_offset: input.anchorOffset ?? null,
    resolved: false,
    author_type: input.authorType ?? 'human',
    agent_name: input.agentName ?? null,
    created_at: now,
    updated_at: now,
  }
  rows.push(row)
  await writeAll(vaultRoot, docId, rows)
  return row
}

export async function updateComment(
  vaultRoot: string,
  docId: string,
  commentId: string,
  content: string,
): Promise<void> {
  const rows = await listComments(vaultRoot, docId)
  const row = rows.find((r) => r.id === commentId)
  if (!row) throw new Error('Comment not found')
  row.content = content
  row.updated_at = new Date().toISOString()
  await writeAll(vaultRoot, docId, rows)
}

export async function toggleResolved(
  vaultRoot: string,
  docId: string,
  commentId: string,
): Promise<void> {
  const rows = await listComments(vaultRoot, docId)
  const row = rows.find((r) => r.id === commentId)
  if (!row) throw new Error('Comment not found')
  row.resolved = !(row.resolved ?? false)
  row.updated_at = new Date().toISOString()
  await writeAll(vaultRoot, docId, rows)
}

export async function removeComment(
  vaultRoot: string,
  docId: string,
  commentId: string,
): Promise<void> {
  const rows = await listComments(vaultRoot, docId)
  // Drop the comment and its whole reply subtree.
  const doomed = new Set<string>([commentId])
  let grew = true
  while (grew) {
    grew = false
    for (const r of rows) {
      if (r.parent_id && doomed.has(r.parent_id) && !doomed.has(r.id)) {
        doomed.add(r.id)
        grew = true
      }
    }
  }
  await writeAll(
    vaultRoot,
    docId,
    rows.filter((r) => !doomed.has(r.id)),
  )
}

/** Unresolved root comments — used by the plan workflow to serialize
 *  feedback into the agent chat. */
export async function unresolvedComments(
  vaultRoot: string,
  docId: string,
): Promise<DbCommentRow[]> {
  return (await listComments(vaultRoot, docId)).filter((r) => !r.resolved)
}

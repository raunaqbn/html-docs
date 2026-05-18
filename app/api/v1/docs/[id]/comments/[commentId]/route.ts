import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import {
  getCommentRowAdmin,
  updateCommentAdmin,
  deleteCommentAdmin,
} from '@/lib/comments-api-ops'
import { guardDocRequest, jsonError } from '../../../../_helpers'

/**
 * Update or delete a single comment.
 *
 * `PATCH  /api/v1/docs/:id/comments/:commentId` — body `{ content }`.
 * `DELETE /api/v1/docs/:id/comments/:commentId`.
 *
 * An agent may only modify or delete comments authored by an agent
 * (`author_type: 'agent'`) — it can never silently edit or remove a
 * human's comment. Resolve/unresolve is a separate endpoint
 * (`.../comments/:commentId/resolve`).
 */

/** Load a comment, verifying it belongs to the doc and is agent-authored. */
async function loadAgentComment(
  admin: Parameters<typeof getCommentRowAdmin>[0],
  documentId: string,
  commentId: string,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const row = await getCommentRowAdmin(admin, commentId)
  if (!row || row.document_id !== documentId) {
    return { ok: false, status: 404, error: 'Comment not found.' }
  }
  if (row.author_type !== 'agent') {
    return {
      ok: false,
      status: 403,
      error: 'Agents may only modify comments authored by an agent.',
    }
  }
  return { ok: true }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  try {
    const { id, commentId } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const allowed = await loadAgentComment(admin, id, commentId)
    if (!allowed.ok) return jsonError(allowed.status, allowed.error)

    let body: { content?: unknown }
    try {
      body = (await req.json()) as { content?: unknown }
    } catch {
      return jsonError(400, 'Invalid JSON body.')
    }
    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!content) return jsonError(400, 'A non-empty "content" field is required.')

    const ok = await updateCommentAdmin(admin, commentId, content)
    if (!ok) return jsonError(500, 'Failed to update comment.')

    revalidatePath(`/documents/${id}`)
    revalidatePath(`/d/${id}`)
    return NextResponse.json({ id: commentId, content })
  } catch (error) {
    console.error('[v1/docs/:id/comments/:commentId] update failed:', error)
    return jsonError(500, 'Failed to update comment.')
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  try {
    const { id, commentId } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const allowed = await loadAgentComment(admin, id, commentId)
    if (!allowed.ok) return jsonError(allowed.status, allowed.error)

    const ok = await deleteCommentAdmin(admin, commentId)
    if (!ok) return jsonError(500, 'Failed to delete comment.')

    revalidatePath(`/documents/${id}`)
    revalidatePath(`/d/${id}`)
    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('[v1/docs/:id/comments/:commentId] delete failed:', error)
    return jsonError(500, 'Failed to delete comment.')
  }
}

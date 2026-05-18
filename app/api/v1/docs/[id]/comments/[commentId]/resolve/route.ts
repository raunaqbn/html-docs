import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { getCommentRowAdmin, setCommentResolvedAdmin } from '@/lib/comments-api-ops'
import { guardDocRequest, jsonError } from '../../../../../_helpers'

/**
 * Resolve or unresolve a comment thread.
 *
 * `POST /api/v1/docs/:id/comments/:commentId/resolve`
 *   body `{ "resolved": true }`  → resolve   (default if body omitted)
 *   body `{ "resolved": false }` → unresolve
 *
 * Resolving is thread management, not editing — an agent may resolve or
 * unresolve any comment on a doc it has write access to, human-authored
 * or not. Idempotent: resolving an already-resolved comment is a no-op
 * that still returns 200.
 */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> },
) {
  try {
    const { id, commentId } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const row = await getCommentRowAdmin(admin, commentId)
    if (!row || row.document_id !== id) {
      return jsonError(404, 'Comment not found.')
    }

    // Body is optional; an empty body resolves the comment.
    let resolved = true
    try {
      const body = (await req.json()) as { resolved?: unknown }
      if (typeof body.resolved === 'boolean') resolved = body.resolved
    } catch {
      // No / invalid body — keep the default (resolve).
    }

    const ok = await setCommentResolvedAdmin(admin, commentId, resolved)
    if (!ok) return jsonError(500, 'Failed to update comment.')

    revalidatePath(`/documents/${id}`)
    revalidatePath(`/d/${id}`)
    return NextResponse.json({ id: commentId, resolved })
  } catch (error) {
    console.error('[v1/docs/:id/comments/:commentId/resolve] failed:', error)
    return jsonError(500, 'Failed to update comment.')
  }
}

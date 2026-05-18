import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../../_helpers'
import { revokeWebhookAdmin } from '@/lib/webhooks-ops'

/**
 * `DELETE /api/v1/docs/:id/webhooks/:webhookId` — revoke a per-document
 * webhook. Scoped to this document, so a doc-token caller can only revoke
 * webhooks on the document its token covers.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; webhookId: string }> },
) {
  try {
    const { id, webhookId } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error

    const ok = await revokeWebhookAdmin(guard.ctx.admin, webhookId, {
      documentId: id,
    })
    if (!ok) return jsonError(500, 'Failed to revoke webhook.')

    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('[v1/docs/:id/webhooks/:webhookId] delete failed:', error)
    return jsonError(500, 'Failed to revoke webhook.')
  }
}

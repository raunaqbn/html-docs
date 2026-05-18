import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../_auth'
import { jsonError } from '../../_helpers'
import { revokeWebhookAdmin } from '@/lib/webhooks-ops'

/**
 * `DELETE /api/v1/webhooks/:webhookId` — revoke a webhook you registered.
 * Agent API key only; scoped to the key owner's own webhooks.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ webhookId: string }> },
) {
  try {
    const { webhookId } = await params
    const auth = await resolveAccountAuth(req)
    if (!auth.ok) return jsonError(auth.status, auth.error)

    const ok = await revokeWebhookAdmin(auth.admin, webhookId, {
      userId: auth.userId,
    })
    if (!ok) return jsonError(500, 'Failed to revoke webhook.')

    return new NextResponse(null, { status: 204 })
  } catch (error) {
    console.error('[v1/webhooks/:id] delete failed:', error)
    return jsonError(500, 'Failed to revoke webhook.')
  }
}

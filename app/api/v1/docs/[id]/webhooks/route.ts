import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { createWebhookAdmin, listWebhooksAdmin } from '@/lib/webhooks-ops'

/**
 * Per-document webhook registration.
 *
 * `POST /api/v1/docs/:id/webhooks` — register a webhook scoped to this
 *   document. Body: { url, event_types?, description? }. Authorized with
 *   an agent key OR a doc share token, so a token-only caller can
 *   subscribe to the one document it holds.
 * `GET  /api/v1/docs/:id/webhooks` — list this document's webhooks.
 *
 * The POST response includes `signing_secret`, shown ONCE.
 */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin, userId } = guard.ctx

    let body: { url?: unknown; event_types?: unknown; description?: unknown }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return jsonError(400, 'Invalid JSON body.')
    }
    if (typeof body.url !== 'string' || !body.url.trim()) {
      return jsonError(400, 'A "url" field is required.')
    }
    const eventTypes = Array.isArray(body.event_types)
      ? body.event_types.filter((t): t is string => typeof t === 'string')
      : null
    const description =
      typeof body.description === 'string' ? body.description.slice(0, 200) : null

    let webhook
    try {
      webhook = await createWebhookAdmin(admin, {
        userId,
        documentId: id,
        url: body.url.trim(),
        eventTypes,
        description,
      })
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : 'Could not register webhook.')
    }

    return NextResponse.json(
      {
        id: webhook.id,
        url: webhook.url,
        document_id: webhook.document_id,
        event_types: webhook.event_types,
        scope: 'document',
        signing_secret: webhook.signing_secret,
        note: 'Store signing_secret now — it is not shown again.',
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs/:id/webhooks] create failed:', error)
    return jsonError(500, 'Failed to register webhook.')
  }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error

    const webhooks = await listWebhooksAdmin(guard.ctx.admin, { documentId: id })
    return NextResponse.json({ webhooks })
  } catch (error) {
    console.error('[v1/docs/:id/webhooks] list failed:', error)
    return jsonError(500, 'Failed to list webhooks.')
  }
}

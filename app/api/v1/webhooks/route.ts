import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { createWebhookAdmin, listWebhooksAdmin } from '@/lib/webhooks-ops'

/**
 * Account-level webhook registration (agent API key only).
 *
 * `POST /api/v1/webhooks` — register a webhook. Body:
 *   { url: string,                       // https, public host
 *     document_id?: string,              // omit = watch ALL docs you own
 *     event_types?: string[],            // omit = all event types
 *     description?: string }
 * The response includes `signing_secret` — shown ONCE. Verify deliveries
 * with HMAC-SHA256 over the raw body (header X-HtmlDocs-Signature).
 *
 * `GET /api/v1/webhooks` — list your webhooks (without secrets).
 *
 * Per-document webhooks can also be registered with a doc share token at
 * POST /api/v1/docs/:id/webhooks.
 */

export async function POST(req: NextRequest) {
  try {
    const auth = await resolveAccountAuth(req)
    if (!auth.ok) return jsonError(auth.status, auth.error)
    const { admin, userId } = auth

    const rl = checkRateLimit(auth.credentialId, 'write')
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Slow down and retry.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      )
    }

    let body: {
      url?: unknown
      document_id?: unknown
      event_types?: unknown
      description?: unknown
    }
    try {
      body = (await req.json()) as typeof body
    } catch {
      return jsonError(400, 'Invalid JSON body.')
    }

    if (typeof body.url !== 'string' || !body.url.trim()) {
      return jsonError(400, 'A "url" field is required.')
    }
    const documentId = typeof body.document_id === 'string' ? body.document_id : null
    const eventTypes = Array.isArray(body.event_types)
      ? body.event_types.filter((t): t is string => typeof t === 'string')
      : null
    const description =
      typeof body.description === 'string' ? body.description.slice(0, 200) : null

    // A per-doc webhook on this route must target a doc the key owner owns.
    if (documentId) {
      const { data: doc } = await admin
        .from('documents')
        .select('owner_id')
        .eq('id', documentId)
        .maybeSingle()
      if (!doc) return jsonError(404, 'Document not found.')
      if (doc.owner_id !== userId) {
        return jsonError(
          403,
          'You can only register a webhook on a document you own. For a ' +
            'shared document, register at POST /api/v1/docs/:id/webhooks.',
        )
      }
    }

    let webhook
    try {
      webhook = await createWebhookAdmin(admin, {
        userId,
        documentId,
        url: body.url.trim(),
        eventTypes,
        description,
      })
    } catch (e) {
      // assertSafeWebhookUrl / insert failures land here.
      return jsonError(400, e instanceof Error ? e.message : 'Could not register webhook.')
    }

    return NextResponse.json(
      {
        id: webhook.id,
        url: webhook.url,
        document_id: webhook.document_id,
        event_types: webhook.event_types,
        scope: webhook.document_id ? 'document' : 'account',
        signing_secret: webhook.signing_secret,
        note: 'Store signing_secret now — it is not shown again.',
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/webhooks] create failed:', error)
    return jsonError(500, 'Failed to register webhook.')
  }
}

export async function GET(req: NextRequest) {
  try {
    const auth = await resolveAccountAuth(req)
    if (!auth.ok) return jsonError(auth.status, auth.error)

    const rl = checkRateLimit(auth.credentialId, 'read')
    if (!rl.ok) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Slow down and retry.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      )
    }

    const webhooks = await listWebhooksAdmin(auth.admin, { userId: auth.userId })
    return NextResponse.json({ webhooks })
  } catch (error) {
    console.error('[v1/webhooks] list failed:', error)
    return jsonError(500, 'Failed to list webhooks.')
  }
}

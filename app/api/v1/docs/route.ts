import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import { parseDocPayload, buildDocUrl } from './_shared'
import { USAGE } from '../_usage'

/**
 * Agent-facing document API — create endpoint.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a shareable
 * document with a live URL in one call.
 *
 * Auth modes:
 *   1. **No auth** — anonymous publish. Creates an unlisted doc with no owner.
 *      Returns a `token` (the doc's share_token) the caller must hold onto
 *      for later updates via `PUT /api/v1/docs/:id`.
 *   2. **Agent API key** — `Authorization: Bearer hdk_…` (or `x-api-key`).
 *      Creates a private doc owned by the key's account. The doc is permanent,
 *      appears in the owner's dashboard, and can be updated with the same key.
 *
 * Inline `<script>` tags are PRESERVED — agents building dashboards,
 * interactive sites, and JS-driven apps need their scripts to survive.
 */

export async function GET() {
  return NextResponse.json(USAGE)
}

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    const admin = createAdminClient()

    // ── Resolve optional agent-key auth ────────────────────────────
    // When present, the doc is created as owned + private. When absent,
    // the doc is anonymous + unlisted (the here.now-style zero-friction
    // path).
    let userId: string | null = null
    const bearerKey = extractBearerKey(req)
    if (bearerKey) {
      const { data: keyRow } = await admin
        .from('agent_api_keys')
        .select('id, user_id, revoked_at')
        .eq('key_hash', hashApiKey(bearerKey))
        .maybeSingle()

      if (!keyRow || keyRow.revoked_at) {
        return NextResponse.json(
          { error: 'Invalid or revoked agent key.' },
          { status: 403 },
        )
      }

      userId = keyRow.user_id

      // Best-effort usage timestamp.
      void admin
        .from('agent_api_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', keyRow.id)
    }

    // ── Create the document ────────────────────────────────────────
    const doc = await createDocumentFromApi(
      admin,
      payload.html,
      payload.title,
      userId,
    )

    const url = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)

    const response: Record<string, unknown> = {
      id: doc.id,
      url,
      token: doc.shareToken,
    }

    // For authenticated publishes, include ownership info.
    if (userId) {
      response.owned = true
      response.visibility = doc.visibility
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    console.error('[v1/docs] create failed:', error)
    const message =
      error instanceof Error ? error.message : 'Failed to create document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/** Extract a bearer token from Authorization header or x-api-key. */
function extractBearerKey(req: NextRequest): string {
  const auth = req.headers.get('authorization') || ''
  const m = auth.match(/^Bearer\s+(.+)$/i)
  if (m) return m[1].trim()
  return (req.headers.get('x-api-key') || '').trim()
}

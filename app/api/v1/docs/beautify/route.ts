import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import { parseDocPayload, buildDocUrl } from '../_shared'
import { generateBeautifiedHtml, DIAGRAM_EMPHASIS } from '@/lib/beautify'

/**
 * POST /api/v1/docs/beautify
 *
 * Like `POST /api/v1/docs`, but first runs the raw HTML/markdown payload
 * through the design-system beautifier (the same engine behind `/api/convert`)
 * so the stored document arrives fully designed, with explanatory inline-SVG
 * diagrams, callouts, and real typography — not a plain re-paste of the source.
 *
 * Body: raw `text/html`/`text/markdown`, or JSON `{ html?, markdown?, title? }`.
 *
 * Auth mirrors `/api/v1/docs`:
 *   - No auth → anonymous unlisted doc; returns `editUrl` + `token`.
 *   - `Authorization: Bearer hdk_…` → private doc owned by the key's account.
 *
 * Returns `{ id, editUrl, url, token, owned?, visibility? }`. Generation is an
 * LLM pass, so this can take 10–60s; callers should show a progress state.
 */
export const runtime = 'nodejs'
export const maxDuration = 120

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    // ── Beautify: raw source → designed HTML document ──────────────
    let beautifiedHtml: string
    try {
      beautifiedHtml = await generateBeautifiedHtml({
        content: payload.html,
        inputFormat: 'html',
        transformation: 'beautify',
        template: 'auto',
        outputFormat: 'html-doc',
        extraInstructions: DIAGRAM_EMPHASIS,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Beautify failed.'
      console.error('[v1/docs/beautify] generation failed:', message)
      // 502: upstream LLM problem, distinct from a bad request.
      return NextResponse.json({ error: message }, { status: 502 })
    }

    const admin = createAdminClient()

    // ── Resolve optional agent-key auth (same scheme as /docs) ──────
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
      void admin
        .from('agent_api_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', keyRow.id)
    }

    // ── Persist the designed document ──────────────────────────────
    const doc = await createDocumentFromApi(admin, beautifiedHtml, payload.title, userId)

    const editUrl = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)
    const response: Record<string, unknown> = {
      id: doc.id,
      url: editUrl,
      editUrl,
      token: doc.shareToken,
      beautified: true,
    }
    if (userId) {
      response.owned = true
      response.visibility = doc.visibility
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    console.error('[v1/docs/beautify] failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to create document.'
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

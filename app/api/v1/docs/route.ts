import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { importDocument } from '@/lib/actions/documents'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateShareCode } from '@/lib/share-url'
import { parseDocPayload, buildDocUrl } from './_shared'

/**
 * Agent-facing document API.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a shareable,
 * unlisted HTML doc — no auth, no install. The created document is anonymous
 * (`owner_id` null, `visibility` 'unlisted'); `importDocument` takes that
 * branch on its own when called without an auth cookie.
 *
 * The response includes a `token` — the doc's secret share token. Hold onto
 * it: `PUT /api/v1/docs/:id` requires it to update the doc later.
 */

const USAGE = {
  endpoints: {
    create: 'POST /api/v1/docs',
    update: 'PUT /api/v1/docs/:id',
  },
  description:
    'Turn an HTML or markdown document into a shareable HTML doc. POST responds ' +
    'with { id, url, token }. Keep the token — PUT /api/v1/docs/:id replaces the ' +
    'doc content and requires it (send as the x-doc-token header or ?token=).',
  notes: [
    'An update replaces the document wholesale and re-derives editable regions, ' +
      'so comments anchored to the previous content are not carried over. The ' +
      'pre-update state is saved to version history and stays restorable.',
  ],
  examples: [
    "curl -X POST <host>/api/v1/docs -H 'Content-Type: text/html' --data-binary @doc.html",
    "curl -X POST '<host>/api/v1/docs?title=My+Plan' -H 'Content-Type: text/markdown' --data-binary @doc.md",
    "curl -X PUT <host>/api/v1/docs/<id> -H 'x-doc-token: <token>' -H 'Content-Type: text/html' --data-binary @doc.html",
  ],
}

export async function GET() {
  return NextResponse.json(USAGE)
}

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    const doc = await importDocument(payload.html, payload.title)
    if (!doc?.id) {
      throw new Error('Document creation returned no id.')
    }

    // Anonymous imports land as 'unlisted' but without share metadata.
    // Mint a share_code (for the clean short /s/<code> link we hand
    // back) and a share_token (for the long /d/<id>?token=… fallback,
    // the /p presentation route, AND the PUT update endpoint's auth).
    let shareToken: string | null = doc.share_token ?? null
    let shareCode: string | null = doc.share_code ?? null
    const patch: { share_token?: string; share_code?: string } = {}
    if (!shareToken) {
      shareToken = randomUUID().slice(0, 8)
      patch.share_token = shareToken
    }
    if (!shareCode) {
      shareCode = generateShareCode()
      patch.share_code = shareCode
    }
    if (Object.keys(patch).length > 0) {
      const admin = createAdminClient()
      const { error } = await admin
        .from('documents')
        .update(patch)
        .eq('id', doc.id)
      if (error) {
        console.error('[v1/docs] share metadata update failed:', error)
        // Nothing persisted — fall back to whatever the doc already had.
        shareToken = doc.share_token ?? null
        shareCode = doc.share_code ?? null
      }
    }

    const url = buildDocUrl(req, doc.id, shareCode, shareToken)
    return NextResponse.json(
      { id: doc.id, url, token: shareToken },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs] create failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to create document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

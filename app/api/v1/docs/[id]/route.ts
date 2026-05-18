import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  replaceDocumentContent,
  snapshotDocumentVersion,
} from '@/lib/document-api-ops'
import { parseDocPayload, buildDocUrl } from '../_shared'

/**
 * Agent-facing document update API.
 *
 * `PUT /api/v1/docs/:id` (and `PATCH`, an alias) replaces the content of a
 * doc created via `POST /api/v1/docs`. It is token-gated: the caller must
 * present the doc's secret share token — returned by the original POST — as
 * the `x-doc-token` header or a `?token=` query param.
 *
 * Only anonymous docs (`owner_id` null — the kind the create endpoint makes)
 * are updatable this way; a doc that has been claimed by a signed-in owner is
 * managed through the editor, not the API.
 */

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    const token =
      req.headers.get('x-doc-token')?.trim() ||
      req.nextUrl.searchParams.get('token')?.trim() ||
      ''
    if (!token) {
      return NextResponse.json(
        { error: 'Missing doc token. Send it as the x-doc-token header or ?token=.' },
        { status: 403 },
      )
    }

    const admin = createAdminClient()
    const { data: doc, error: lookupError } = await admin
      .from('documents')
      .select('id, owner_id, share_token, share_code')
      .eq('id', id)
      .single()

    if (lookupError || !doc) {
      return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
    }

    // Mirror deleteDocumentAuthorized: only anonymous docs are token-updatable,
    // and the token must match either the share_token or the share_code.
    const authorized =
      doc.owner_id == null &&
      (token === doc.share_token || token === doc.share_code)
    if (!authorized) {
      return NextResponse.json(
        { error: 'Invalid token for this document.' },
        { status: 403 },
      )
    }

    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    // Snapshot the PRE-update state so an API change is restorable from the
    // version history panel, just like a manual edit. Best-effort: a snapshot
    // failure is logged inside the helper but does not block the update.
    await snapshotDocumentVersion(admin, id)

    await replaceDocumentContent(admin, id, payload.html, payload.title)

    const url = buildDocUrl(req, id, doc.share_code ?? null, doc.share_token ?? null)
    return NextResponse.json({ id, url }, { status: 200 })
  } catch (error) {
    console.error('[v1/docs/:id] update failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

// PATCH behaves identically — a full-content replace either way.
export const PATCH = PUT

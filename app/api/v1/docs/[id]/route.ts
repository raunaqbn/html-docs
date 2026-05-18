import { NextRequest, NextResponse } from 'next/server'
import {
  replaceDocumentContent,
  snapshotDocumentVersion,
  fetchAllRegionsAdmin,
} from '@/lib/document-api-ops'
import { guardDocRequest, jsonError } from '../../_helpers'
import { parseDocPayload, buildDocUrl } from '../_shared'

/**
 * Agent-facing document read + update API.
 *
 * `GET  /api/v1/docs/:id` — read a doc's content, regions, and metadata.
 * `PUT  /api/v1/docs/:id` — replace a doc's content wholesale.
 * `PATCH` — alias of `PUT`.
 *
 * Auth (see app/api/v1/_auth.ts): either an agent API key
 * (`Authorization: Bearer hdk_…`) or a per-doc share token (`x-doc-token`
 * header / `?token=`). For a human-owned doc, a token write additionally
 * requires the owner to have enabled link editing.
 *
 * A `PUT` re-derives every region key, so comments anchored to the old
 * content are orphaned — prefer `PATCH /api/v1/docs/:id/regions/:key` for
 * targeted edits. The pre-update state is always snapshotted to version
 * history, so a `PUT` is restorable.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin, document } = guard.ctx

    const { data: full } = await admin
      .from('documents')
      .select('html_content, updated_at')
      .eq('id', id)
      .maybeSingle()
    if (!full) return jsonError(404, 'Document not found.')

    const regions = await fetchAllRegionsAdmin(admin, id)

    return NextResponse.json({
      id,
      title: document.title,
      visibility: document.visibility,
      share_can_edit: Boolean(document.share_can_edit),
      html_content: full.html_content,
      regions,
      updated_at: full.updated_at,
    })
  } catch (error) {
    console.error('[v1/docs/:id] read failed:', error)
    return jsonError(500, 'Failed to read document.')
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin, document, agentName } = guard.ctx

    const payload = await parseDocPayload(req)
    if (!payload.ok) return jsonError(payload.status, payload.error)

    // Snapshot the PRE-update state so the change is restorable from the
    // version history panel. Best-effort — a snapshot failure is logged
    // inside the helper and does not block the update.
    await snapshotDocumentVersion(admin, id, agentName)

    await replaceDocumentContent(admin, id, payload.html, payload.title)

    const url = buildDocUrl(req, id, document.share_code, document.share_token)
    return NextResponse.json({ id, url }, { status: 200 })
  } catch (error) {
    console.error('[v1/docs/:id] update failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return jsonError(500, message)
  }
}

// PATCH behaves identically — a full-content replace either way.
export const PATCH = PUT

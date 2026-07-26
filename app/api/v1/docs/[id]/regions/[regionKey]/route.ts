import { NextRequest, NextResponse } from 'next/server'
import { updateBlockContentAdmin } from '@/lib/block-api-ops'
import { createVersionAdmin } from '@/lib/versions-api-ops'
import { guardDocRequest, jsonError } from '../../../../_helpers'
import { apiActor } from '../../../../_auth'
import { MAX_BODY_BYTES } from '../../../_shared'
import { isRegionKey } from '../../blocks/_shared'

/**
 * Region-level read + edit.
 *
 * `GET   /api/v1/docs/:id/regions/:regionKey` — read one region's content.
 * `PATCH /api/v1/docs/:id/regions/:regionKey` — replace one region's content.
 *
 * Unlike `PUT /api/v1/docs/:id` (a full re-parse that re-derives every
 * region key and orphans anchored comments), a region `PATCH` touches
 * only the named region — every other region, and the comments anchored
 * to it, are left intact. This is the precise, anchor-preserving edit
 * path agents should prefer.
 *
 * Body: JSON `{ "content": "<p>…</p>" }` or a raw `text/html` body.
 * A `404` is returned for an unknown region key — a region key absent
 * from the shell HTML is never created.
 */

/** Extract the new region content from a JSON or raw-text request body. */
async function readContent(
  req: NextRequest,
): Promise<{ ok: true; content: string } | { ok: false; status: number; error: string }> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase()
  let content: string

  if (contentType.includes('application/json')) {
    try {
      const body = (await req.json()) as { content?: unknown }
      if (typeof body.content !== 'string') {
        return { ok: false, status: 400, error: 'Body must be JSON with a string "content" field.' }
      }
      content = body.content
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON body.' }
    }
  } else {
    content = await req.text()
  }

  if (!content.trim()) {
    return { ok: false, status: 400, error: 'Empty region content.' }
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Region content too large (max 2 MB).' }
  }
  return { ok: true, content }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; regionKey: string }> },
) {
  try {
    const { id, regionKey } = await params
    if (!isRegionKey(regionKey)) return jsonError(400, 'Invalid region key.')
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const { data: region } = await admin
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', id)
      .eq('region_key', regionKey)
      .maybeSingle()

    if (!region) return jsonError(404, `No region "${regionKey}" on this document.`)
    return NextResponse.json(region)
  } catch (error) {
    console.error('[v1/docs/:id/regions] read failed:', error)
    return jsonError(500, 'Failed to read region.')
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; regionKey: string }> },
) {
  try {
    const { id, regionKey } = await params
    if (!isRegionKey(regionKey)) return jsonError(400, 'Invalid region key.')
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin, document } = guard.ctx

    const body = await readContent(req)
    if (!body.ok) return jsonError(body.status, body.error)

    // On a human-owned doc, checkpoint the current state first so an
    // API edit is restorable. createVersionAdmin dedups + prunes, so
    // a burst of region edits won't flood the version history.
    if (document.owner_id != null) {
      await createVersionAdmin(admin, id, { author: apiActor(guard.ctx) })
    }

    const result = await updateBlockContentAdmin(
      admin,
      id,
      regionKey,
      body.content,
    )
    if (!result.ok) {
      return jsonError(404, `No region "${regionKey}" on this document.`)
    }

    return NextResponse.json({
      region_key: regionKey,
      content: result.content,
      type: result.type,
    })
  } catch (error) {
    console.error('[v1/docs/:id/regions] update failed:', error)
    return jsonError(500, 'Failed to update region.')
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { revalidateDocumentViews } from '@/lib/document-cache'
import { listVersionsAdmin, createVersionAdmin } from '@/lib/versions-api-ops'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { apiActor } from '../../../_auth'

/**
 * Document version history.
 *
 * `GET  /api/v1/docs/:id/versions` — list versions, newest first. The
 *   heavy `snapshot` blob is omitted unless `?include=snapshot` is set.
 * `POST /api/v1/docs/:id/versions` — capture a version of the current
 *   state. Body `{ "name": "Draft sent to client" }` (name optional —
 *   omit for an auto-style timestamped version). A capture that records
 *   no change since the latest version is deduped.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const includeSnapshot = req.nextUrl.searchParams.get('include') === 'snapshot'
    const versions = await listVersionsAdmin(admin, id)

    return NextResponse.json({
      versions: versions.map((v) => ({
        id: v.id,
        version_number: v.version_number,
        name: v.name,
        author_type: v.author_type,
        agent_name: v.agent_name,
        created_by_name: v.created_by_name,
        created_at: v.created_at,
        region_count: v.snapshot?.regions?.length ?? 0,
        ...(includeSnapshot ? { snapshot: v.snapshot } : {}),
      })),
    })
  } catch (error) {
    console.error('[v1/docs/:id/versions] list failed:', error)
    return jsonError(500, 'Failed to list versions.')
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    let name: string | undefined
    try {
      const body = (await req.json()) as { name?: unknown }
      if (typeof body.name === 'string') name = body.name
    } catch {
      // No body — an unnamed (timestamped) version.
    }

    const version = await createVersionAdmin(admin, id, {
      name,
      author: apiActor(guard.ctx),
    })
    if (!version) return jsonError(500, 'Failed to create version.')

    await revalidateDocumentViews(id)
    return NextResponse.json(
      {
        id: version.id,
        version_number: version.version_number,
        name: version.name,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs/:id/versions] create failed:', error)
    return jsonError(500, 'Failed to create version.')
  }
}

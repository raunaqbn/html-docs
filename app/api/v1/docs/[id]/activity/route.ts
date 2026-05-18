import { NextRequest, NextResponse } from 'next/server'
import { listEventsAdmin } from '@/lib/events-ops'
import { guardDocRequest, jsonError } from '../../../_helpers'

/**
 * Document activity feed.
 *
 * `GET /api/v1/docs/:id/activity` — recent events on the document, newest
 * first: comments created/edited/deleted/resolved, versions captured, and
 * content changes. Captures human (in-app) and agent (API) activity alike.
 *
 * Query params:
 *   since=<ISO timestamp>   only events strictly after it (cheap polling)
 *   type=<csv>              restrict to event types, e.g. comment.created
 *   limit=<n>               page size (default 50, max 200)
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

    const sp = req.nextUrl.searchParams
    const since = sp.get('since') || undefined
    const types = sp
      .get('type')
      ?.split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    const limitParam = sp.get('limit')
    const limit = limitParam ? Number.parseInt(limitParam, 10) : undefined

    const events = await listEventsAdmin(admin, id, { since, types, limit })
    return NextResponse.json({ events })
  } catch (error) {
    console.error('[v1/docs/:id/activity] failed:', error)
    return jsonError(500, 'Failed to read activity.')
  }
}

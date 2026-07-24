import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../../_auth'
import { jsonError } from '../../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { loadOwnedVideo, upsertManualOverride } from '@/lib/course-video-ops'

const ALLOWED_PROPERTIES = new Set([
  'x', 'y', 'width', 'height', 'text', 'color', 'backgroundColor', 'opacity', 'fontSize', 'zIndex',
])

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const { data, error } = await auth.admin.from('video_manual_overrides').select('*').eq('composition_id', id)
  if (error) return jsonError(500, `Could not read manual overrides: ${error.message}`)
  return NextResponse.json({ overrides: data ?? [] })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  let body: { scene_id?: string; element_id?: string; properties?: Record<string, unknown> }
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  if (!body.scene_id || !body.element_id || !body.properties) {
    return jsonError(400, 'scene_id, element_id, and properties are required.')
  }
  const invalid = Object.keys(body.properties).filter((key) => !ALLOWED_PROPERTIES.has(key))
  if (invalid.length) return jsonError(400, `Unsupported override properties: ${invalid.join(', ')}.`)
  try {
    const override = await upsertManualOverride(auth.admin, auth.userId, id, {
      sceneId: body.scene_id,
      elementId: body.element_id,
      properties: body.properties,
    })
    if (!override) return jsonError(404, 'Video not found.')
    return NextResponse.json({ override })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not save manual override.')
  }
}

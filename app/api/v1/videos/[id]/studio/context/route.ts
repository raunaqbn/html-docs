import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../../_auth'
import { jsonError } from '../../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { loadOwnedVideo, updateStudioSelection } from '@/lib/course-video-ops'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const context = video.generation_metadata?.studio_context ?? null
  return NextResponse.json({
    composition_id: id,
    project_version_id: video.current_project_version_id,
    selection: context,
    composition: video.composition,
  })
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  try {
    const selection = await updateStudioSelection(auth.admin, auth.userId, id, body)
    if (!selection) return jsonError(404, 'Video not found.')
    return NextResponse.json({ selection })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not save Studio selection.')
  }
}

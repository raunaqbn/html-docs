import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../../_auth'
import { jsonError } from '../../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { createStudioEditRequest, loadOwnedVideo } from '@/lib/course-video-ops'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const { data, error } = await auth.admin
    .from('video_edit_requests')
    .select('*')
    .eq('composition_id', id)
    .order('created_at', { ascending: false })
  if (error) return jsonError(500, `Could not read edit requests: ${error.message}`)
  return NextResponse.json({ requests: data ?? [] })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  let body: { instruction?: string; selection_context?: Record<string, unknown> }
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  if (!body.instruction?.trim()) return jsonError(400, 'instruction is required.')
  try {
    const request = await createStudioEditRequest(
      auth.admin,
      auth.userId,
      id,
      body.instruction,
      body.selection_context,
    )
    if (!request) return jsonError(404, 'Video not found.')
    return NextResponse.json({ request }, { status: 201 })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not create edit request.')
  }
}

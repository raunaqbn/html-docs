import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../../_auth'
import { jsonError } from '../../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { loadOwnedVideo, upsertStudioDraft } from '@/lib/course-video-ops'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const { data, error } = await auth.admin
    .from('video_studio_drafts')
    .select('*')
    .eq('composition_id', id)
    .eq('owner_id', auth.userId)
    .maybeSingle()
  if (error) return jsonError(500, `Could not read Studio draft: ${error.message}`)
  return NextResponse.json({ draft: data })
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  let patch: Record<string, unknown>
  try {
    patch = await req.json() as Record<string, unknown>
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  try {
    const draft = await upsertStudioDraft(auth.admin, auth.userId, id, patch)
    if (!draft) return jsonError(404, 'Video not found.')
    return NextResponse.json({ draft })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not save Studio draft.')
  }
}

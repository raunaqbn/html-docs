import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { completeLocalHtmlVideoUpload } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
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
  if (typeof body.render_id !== 'string') return jsonError(400, 'render_id is required.')
  try {
    const result = await completeLocalHtmlVideoUpload({
      documentId: null,
      compositionId: id,
      renderId: body.render_id,
      authenticatedUserId: auth.userId,
      frameCount: typeof body.frame_count === 'number' ? body.frame_count : undefined,
      fileSizeBytes: typeof body.file_size_bytes === 'number' ? body.file_size_bytes : undefined,
    })
    return NextResponse.json({
      title: result.title,
      video_url: result.videoUrl,
      poster_url: result.posterUrl,
      share_url: result.shareUrl,
      studio_url: `/videos/${id}/studio`,
    })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not complete standalone video upload.')
  }
}

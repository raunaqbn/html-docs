import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../../../_helpers'
import { completeLocalHtmlVideoUpload } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; compositionId: string }> },
) {
  const { id, compositionId } = await params
  const guard = await guardDocRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { ctx } = guard
  if (!ctx.userId) return jsonError(401, 'Local video publishing requires an account API key.')

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  if (typeof body.render_id !== 'string') return jsonError(400, 'render_id is required.')

  try {
    const result = await completeLocalHtmlVideoUpload({
      documentId: id,
      compositionId,
      renderId: body.render_id,
      authenticatedUserId: ctx.userId,
      frameCount: typeof body.frame_count === 'number' ? body.frame_count : undefined,
      fileSizeBytes: typeof body.file_size_bytes === 'number' ? body.file_size_bytes : undefined,
    })
    if (!result.insertion) return jsonError(422, 'Document-linked video completed without an inserted region.')
    return NextResponse.json({
      title: result.title,
      video_url: result.videoUrl,
      poster_url: result.posterUrl,
      share_url: result.shareUrl,
      inserted_region_key: result.insertion.mediaRegionKey,
    })
  } catch (error) {
    console.error('[v1/docs/:id/videos/:compositionId/complete] failed:', error)
    return jsonError(422, error instanceof Error ? error.message : 'Could not complete local video upload.')
  }
}

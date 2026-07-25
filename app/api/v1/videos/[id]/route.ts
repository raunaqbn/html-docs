import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../_auth'
import { jsonError } from '../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { loadOwnedVideo } from '@/lib/course-video-ops'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const { data: render, error } = await auth.admin
    .from('video_renders')
    .select('id, status, format, quality, output_url, poster_url, file_size_bytes, completed_at')
    .eq('composition_id', id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return jsonError(500, `Could not read latest render: ${error.message}`)
  return NextResponse.json({
    video,
    latest_render: render,
    player_url: video.share_code ? `/v/${video.share_code}` : null,
    studio_url: `/videos/${id}/studio`,
  })
}

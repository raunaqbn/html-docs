import { buildPlayerDocument } from '@html-docs/html-video'
import { getSharedHtmlVideoByCode } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const revalidate = 300

export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const video = await getSharedHtmlVideoByCode(code)
  if (!video?.composition) return new Response('Live composition unavailable.', { status: 404 })
  return new Response(buildPlayerDocument(video.composition), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': [
        "default-src 'none'",
        "script-src 'unsafe-inline'",
        "style-src 'unsafe-inline'",
        'img-src data: blob:',
        'font-src data:',
        'media-src data: blob:',
        "frame-ancestors 'self'",
      ].join('; '),
    },
  })
}

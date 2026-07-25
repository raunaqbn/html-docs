import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { prepareLocalHtmlVideoUpload } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * Register a composition that Codex or Claude already authored and rendered
 * locally. Returns one-use Supabase upload tokens; media never crosses Vercel.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardDocRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { ctx } = guard
  if (!ctx.userId) return jsonError(401, 'Local video publishing requires an account API key.')
  if (ctx.document.owner_id !== ctx.userId) return jsonError(403, 'Only the document owner can add generated videos.')

  let body: Record<string, unknown>
  try {
    body = await req.json() as Record<string, unknown>
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }

  try {
    const result = await prepareLocalHtmlVideoUpload({
      documentId: id,
      kind: 'document',
      projectId: typeof body.project_id === 'string' ? body.project_id : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt : '',
      composition: body.composition,
      title: typeof body.title === 'string' ? body.title : undefined,
      afterRegionKey: typeof body.after_region_key === 'string' ? body.after_region_key : undefined,
      replaceRegionKey: typeof body.replace_region_key === 'string' ? body.replace_region_key : undefined,
      quality: ['draft', 'standard', 'high'].includes(String(body.quality))
        ? body.quality as 'draft' | 'standard' | 'high'
        : 'standard',
      provider: ['codex', 'claude', 'other-local-agent'].includes(String(body.provider))
        ? body.provider as 'codex' | 'claude' | 'other-local-agent'
        : 'other-local-agent',
      model: typeof body.model === 'string' ? body.model : undefined,
    }, ctx.userId)

    return NextResponse.json({
      composition_id: result.compositionId,
      render_id: result.renderId,
      upload: {
        bucket: result.bucket,
        supabase_url: result.supabaseUrl,
        supabase_anon_key: result.supabaseAnonKey,
        video: result.video,
        poster: result.poster,
      },
      validation: result.validationReport,
    }, { status: 201 })
  } catch (error) {
    console.error('[v1/docs/:id/videos] local upload preparation failed:', error)
    return jsonError(422, error instanceof Error ? error.message : 'Could not prepare local video upload.')
  }
}

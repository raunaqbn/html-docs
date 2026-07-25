import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { prepareLocalHtmlVideoUpload } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const { data, error } = await auth.admin
    .from('video_compositions')
    .select('id, share_code, kind, document_id, title, status, version, width, height, fps, duration_ms, provider, model, created_at, updated_at')
    .eq('owner_id', auth.userId)
    .order('updated_at', { ascending: false })
  if (error) return jsonError(500, `Failed to list videos: ${error.message}`)
  return NextResponse.json({ videos: data ?? [] })
}

/** Prepare one-use uploads for a locally rendered standalone video. */
export async function POST(req: NextRequest) {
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
    const result = await prepareLocalHtmlVideoUpload({
      documentId: null,
      kind: 'standalone',
      projectId: typeof body.project_id === 'string' ? body.project_id : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt : '',
      composition: body.composition,
      title: typeof body.title === 'string' ? body.title : undefined,
      quality: ['draft', 'standard', 'high'].includes(String(body.quality))
        ? body.quality as 'draft' | 'standard' | 'high'
        : 'standard',
      provider: ['codex', 'claude', 'other-local-agent'].includes(String(body.provider))
        ? body.provider as 'codex' | 'claude' | 'other-local-agent'
        : 'other-local-agent',
      model: typeof body.model === 'string' ? body.model : undefined,
    }, auth.userId)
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
    return jsonError(422, error instanceof Error ? error.message : 'Could not prepare standalone video upload.')
  }
}

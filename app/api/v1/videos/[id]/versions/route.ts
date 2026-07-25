import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { createVideoProjectVersion, loadOwnedVideo } from '@/lib/course-video-ops'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const video = await loadOwnedVideo(auth.admin, auth.userId, id)
  if (!video) return jsonError(404, 'Video not found.')
  const { data, error } = await auth.admin
    .from('video_project_versions')
    .select('id, version, parent_version_id, quality_report, generation_hash, created_by, created_at')
    .eq('composition_id', id)
    .order('version', { ascending: false })
  if (error) return jsonError(500, `Could not list versions: ${error.message}`)
  let currentProject = null
  if (req.nextUrl.searchParams.get('include') === 'current' && video.current_project_version_id) {
    const { data: current, error: currentError } = await auth.admin
      .from('video_project_versions')
      .select('*')
      .eq('id', video.current_project_version_id)
      .eq('composition_id', id)
      .maybeSingle()
    if (currentError) return jsonError(500, `Could not read current project version: ${currentError.message}`)
    currentProject = current
  }
  return NextResponse.json({
    current_version_id: video.current_project_version_id,
    current_project: currentProject,
    versions: data ?? [],
  })
}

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
  if (!body.project_bundle || !body.composition) {
    return jsonError(400, 'project_bundle and composition are required.')
  }
  try {
    const version = await createVideoProjectVersion(auth.admin, auth.userId, id, {
      projectBundle: body.project_bundle,
      composition: body.composition,
      audioManifest: body.audio_manifest,
      captionManifest: body.caption_manifest,
      qualityReport: body.quality_report,
      sourceProvenance: body.source_provenance,
      generationHash: typeof body.generation_hash === 'string' ? body.generation_hash : undefined,
      createdBy: auth.agentName,
    })
    if (!version) return jsonError(404, 'Video not found.')
    return NextResponse.json({ version }, { status: 201 })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not create project version.')
  }
}

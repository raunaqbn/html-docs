import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { createOrVersionCourse } from '@/lib/course-video-ops'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function GET(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const { data, error } = await auth.admin
    .from('courses')
    .select('id, logical_id, title, description, status, visibility, current_version, published_version, share_code, created_at, updated_at')
    .eq('owner_id', auth.userId)
    .order('updated_at', { ascending: false })
  if (error) return jsonError(500, `Failed to list courses: ${error.message}`)
  return NextResponse.json({ courses: data ?? [] })
}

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
    const result = await createOrVersionCourse(auth.admin, auth.userId, {
      project: body.project,
      publishManifest: body.publish_manifest,
      sourceManifest: body.source_manifest,
      evidenceManifest: body.evidence_manifest,
    })
    return NextResponse.json({
      course_id: result.id,
      version: result.version,
      visibility: result.visibility,
      preview_url: `/courses/${result.id}`,
      published: false,
    }, { status: 201 })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not create course preview.')
  }
}

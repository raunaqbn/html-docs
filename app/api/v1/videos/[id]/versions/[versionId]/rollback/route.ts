import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../../../_auth'
import { jsonError } from '../../../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { rollbackVideoProjectVersion } from '@/lib/course-video-ops'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  const { id, versionId } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  try {
    const version = await rollbackVideoProjectVersion(auth.admin, auth.userId, id, versionId)
    if (!version) return jsonError(404, 'Video or version not found.')
    return NextResponse.json({ current_version: version })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not roll back video.')
  }
}

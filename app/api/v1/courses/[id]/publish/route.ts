import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { publishOwnedCourse } from '@/lib/course-video-ops'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  let body: { visibility?: 'private' | 'unlisted' | 'public' }
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  if (!body.visibility || !['private', 'unlisted', 'public'].includes(body.visibility)) {
    return jsonError(400, 'visibility must be private, unlisted, or public.')
  }
  try {
    const course = await publishOwnedCourse(auth.admin, auth.userId, id, body.visibility)
    if (!course) return jsonError(404, 'Course not found.')
    return NextResponse.json({
      course,
      published: body.visibility !== 'private',
      url: body.visibility === 'private' ? `/courses/${course.id}` : `/c/${course.share_code}`,
    })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not publish course.')
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../_auth'
import { jsonError } from '../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { getOwnedCourse } from '@/lib/course-video-ops'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  try {
    const course = await getOwnedCourse(auth.admin, auth.userId, id)
    if (!course) return jsonError(404, 'Course not found.')
    const projectFiles = await Promise.all(course.project_files.map(async (file: {
      relative_path: string
      storage_path: string
      sha256: string
      bytes: number
      mime_type: string
    }) => {
      const { data } = await auth.admin.storage.from('course-projects').createSignedUrl(file.storage_path, 3600)
      return {
        path: file.relative_path,
        sha256: file.sha256,
        bytes: file.bytes,
        content_type: file.mime_type,
        download_url: data?.signedUrl ?? null,
      }
    }))
    return NextResponse.json({ course: { ...course, project_files: projectFiles } })
  } catch (error) {
    return jsonError(500, error instanceof Error ? error.message : 'Could not read course.')
  }
}

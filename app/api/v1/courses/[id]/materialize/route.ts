import { NextRequest, NextResponse } from 'next/server'
import { courseProjectSchema } from '@html-docs/html-video/course'
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { getOwnedCourse, materializeCourseSite } from '@/lib/course-video-ops'

export const runtime = 'nodejs'
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  try {
    const course = await getOwnedCourse(auth.admin, auth.userId, id)
    if (!course) return jsonError(404, 'Course not found.')
    const project = courseProjectSchema.parse(course.project)
    const required = new Set(['index.html', ...project.modules.flatMap((module) => module.lessons.map((lesson) => lesson.page))])
    const records = (course.project_files as Array<{ relative_path: string; storage_path: string }>).filter((file) => required.has(file.relative_path))
    const found = new Set(records.map((record) => record.relative_path))
    const missing = [...required].filter((path) => path !== 'index.html' && !found.has(path))
    if (missing.length) return jsonError(422, `Course upload is missing lesson pages: ${missing.join(', ')}`)
    const files: Record<string, string> = {}
    for (const record of records) {
      const { data, error } = await auth.admin.storage.from('course-projects').download(record.storage_path)
      if (error || !data) throw new Error(`Could not read ${record.relative_path}: ${error?.message ?? 'unknown error'}`)
      files[record.relative_path] = await data.text()
    }
    const site = await materializeCourseSite(auth.admin, auth.userId, id, files)
    if (!site) return jsonError(404, 'Course not found.')
    return NextResponse.json({
      course_id: id,
      site,
      preview_url: `/courses/${id}`,
      site_url: `/site/${site.siteSlug}`,
      public: false,
    })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not materialize course site.')
  }
}

import { posix } from 'node:path'
import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../../_auth'
import { jsonError } from '../../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { getOwnedCourse } from '@/lib/course-video-ops'

const BUCKET = 'course-projects'
const MAX_FILES = 50
const MAX_FILE_BYTES = 100 * 1024 * 1024

interface ProjectFile {
  path: string
  sha256: string
  bytes: number
  content_type?: string
  storage_path?: string
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const course = await getOwnedCourse(auth.admin, auth.userId, id)
  if (!course) return jsonError(404, 'Course not found.')
  let body: { version?: number; files?: ProjectFile[] }
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  const version = body.version ?? course.current_version
  if (!Number.isInteger(version) || version < 1 || version > course.current_version) {
    return jsonError(400, 'version must identify an existing course preview version.')
  }
  if (!Array.isArray(body.files) || !body.files.length || body.files.length > MAX_FILES) {
    return jsonError(400, `files must contain 1–${MAX_FILES} project files.`)
  }
  try {
    const uploads = await Promise.all(body.files.map(async (file) => {
      const relativePath = safeProjectPath(file.path)
      if (!/^[a-f0-9]{64}$/i.test(file.sha256)) throw new Error(`Invalid sha256 for ${relativePath}.`)
      if (!Number.isInteger(file.bytes) || file.bytes < 0 || file.bytes > MAX_FILE_BYTES) {
        throw new Error(`${relativePath} exceeds the per-file project limit.`)
      }
      const storagePath = `${auth.userId}/${id}/v${version}/${relativePath}`
      const { data, error } = await auth.admin.storage.from(BUCKET).createSignedUploadUrl(storagePath, { upsert: true })
      if (error || !data) throw new Error(`Could not authorize ${relativePath}: ${error?.message ?? 'unknown error'}`)
      return {
        path: relativePath,
        storage_path: storagePath,
        token: data.token,
        sha256: file.sha256,
        bytes: file.bytes,
        content_type: file.content_type ?? 'application/octet-stream',
      }
    }))
    return NextResponse.json({
      bucket: BUCKET,
      supabase_url: process.env.NEXT_PUBLIC_SUPABASE_URL,
      supabase_anon_key: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      version,
      uploads,
    }, { status: 201 })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not prepare project upload.')
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  const course = await getOwnedCourse(auth.admin, auth.userId, id)
  if (!course) return jsonError(404, 'Course not found.')
  let body: { version?: number; files?: ProjectFile[] }
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }
  const version = body.version ?? course.current_version
  if (!Array.isArray(body.files) || !body.files.length || body.files.length > MAX_FILES) {
    return jsonError(400, `files must contain 1–${MAX_FILES} completed project files.`)
  }
  try {
    const records = []
    for (const file of body.files) {
      const relativePath = safeProjectPath(file.path)
      const expectedStoragePath = `${auth.userId}/${id}/v${version}/${relativePath}`
      if (file.storage_path !== expectedStoragePath) throw new Error(`Unexpected storage path for ${relativePath}.`)
      const directory = posix.dirname(expectedStoragePath)
      const name = posix.basename(expectedStoragePath)
      const { data, error } = await auth.admin.storage.from(BUCKET).list(directory, { search: name, limit: 5 })
      if (error || !data?.some((entry) => entry.name === name)) throw new Error(`Uploaded project file is missing: ${relativePath}.`)
      records.push({
        course_id: id,
        version,
        relative_path: relativePath,
        storage_path: expectedStoragePath,
        sha256: file.sha256,
        bytes: file.bytes,
        mime_type: file.content_type ?? 'application/octet-stream',
      })
    }
    const { error } = await auth.admin.from('course_project_files').upsert(records, {
      onConflict: 'course_id,version,relative_path',
    })
    if (error) throw new Error(`Could not finalize project files: ${error.message}`)
    return NextResponse.json({ course_id: id, version, files: records.length })
  } catch (error) {
    return jsonError(422, error instanceof Error ? error.message : 'Could not complete project upload.')
  }
}

function safeProjectPath(path: string) {
  const normalized = posix.normalize(path.replaceAll('\\', '/')).replace(/^\/+/, '')
  if (!normalized || normalized === '.' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new Error(`Project path escapes its root: ${path}`)
  }
  return normalized
}

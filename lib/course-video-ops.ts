import { randomUUID } from 'node:crypto'
import { courseProjectSchema, type CourseProject } from '@html-docs/html-video/course'
import { videoCompositionSchema } from '@html-docs/html-video/types'
import { validateCompositionStatic } from '@html-docs/html-video/validate'
import type { createAdminClient } from '@/lib/supabase/admin'
import { createDocumentFromApi, replaceDocumentContent } from '@/lib/document-api-ops'
import { publishSiteAsUser } from '@/lib/site-ops'

type AdminClient = ReturnType<typeof createAdminClient>

export async function createOrVersionCourse(
  admin: AdminClient,
  ownerId: string,
  input: {
    project: unknown
    publishManifest?: unknown
    sourceManifest?: unknown
    evidenceManifest?: unknown
  },
) {
  const project = courseProjectSchema.parse(input.project)
  const { data: existing } = await admin
    .from('courses')
    .select('id, current_version, published_version')
    .eq('owner_id', ownerId)
    .eq('logical_id', project.id)
    .maybeSingle()
  const now = new Date().toISOString()
  const courseId = existing?.id ?? randomUUID()
  const version = (existing?.current_version ?? 0) + 1
  const courseRecord = {
    id: courseId,
    owner_id: ownerId,
    logical_id: project.id,
    title: project.title,
    description: project.description,
    audience: project.audience,
    depth: project.depth,
    status: 'preview',
    visibility: 'private',
    current_version: version,
    project: { ...project, visibility: 'private' },
    design_settings: { path: project.designPath },
    voice_settings: { profile: project.voiceProfile },
    website_settings: {
      ...project.website,
      publish_manifest: input.publishManifest ?? null,
    },
    updated_at: now,
  }
  if (existing) {
    const { error } = await admin.from('courses').update(courseRecord).eq('id', courseId)
    if (error) throw new Error(`Could not create course version: ${error.message}`)
  } else {
    const { error } = await admin.from('courses').insert({ ...courseRecord, created_at: now })
    if (error) throw new Error(`Could not create course: ${error.message}`)
  }

  const { error: snapshotError } = await admin.from('course_source_snapshots').insert({
    course_id: courseId,
    version,
    fingerprint: project.generation.sourceFingerprint,
    source_manifest: input.sourceManifest ?? {
      fingerprint: project.generation.sourceFingerprint,
      privacy: { uploadMode: 'used-excerpts' },
    },
    evidence_manifest: input.evidenceManifest ?? [],
    privacy_metadata: { upload_mode: 'used-excerpts', private_preview: true },
  })
  if (snapshotError) throw new Error(`Could not save source snapshot: ${snapshotError.message}`)

  const lessons = project.modules.flatMap((module, modulePosition) =>
    module.lessons.map((lesson, lessonPosition) => ({
      course_id: courseId,
      logical_id: lesson.id,
      module_id: module.id,
      module_position: modulePosition,
      lesson_position: lessonPosition,
      slug: lesson.slug,
      title: lesson.title,
      summary: lesson.summary,
      objectives: lesson.objectives,
      prerequisites: lesson.prerequisites,
      evidence_ids: lesson.evidenceIds,
      source_dependencies: lesson.sourceDependencies,
      document_id: lesson.documentId ?? null,
      composition_id: lesson.compositionId ?? null,
      knowledge_checks: lesson.checks,
      status: lesson.status,
      updated_at: now,
    })),
  )
  const { error: lessonError } = await admin
    .from('course_lessons')
    .upsert(lessons, { onConflict: 'course_id,logical_id' })
  if (lessonError) throw new Error(`Could not save course lessons: ${lessonError.message}`)

  return { id: courseId, version, visibility: 'private' as const, project }
}

export async function getOwnedCourse(
  admin: AdminClient,
  ownerId: string,
  courseId: string,
) {
  const { data: course, error } = await admin
    .from('courses')
    .select('*')
    .eq('id', courseId)
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) throw new Error(`Could not read course: ${error.message}`)
  if (!course) return null
  const [{ data: lessons }, { data: snapshots }, { data: projectFiles }] = await Promise.all([
    admin.from('course_lessons').select('*').eq('course_id', courseId).order('module_position').order('lesson_position'),
    admin.from('course_source_snapshots').select('*').eq('course_id', courseId).order('version', { ascending: false }),
    admin.from('course_project_files').select('*').eq('course_id', courseId).eq('version', course.current_version).order('relative_path'),
  ])
  return {
    ...course,
    lessons: lessons ?? [],
    source_snapshots: snapshots ?? [],
    project_files: projectFiles ?? [],
  }
}

export async function publishOwnedCourse(
  admin: AdminClient,
  ownerId: string,
  courseId: string,
  visibility: 'private' | 'unlisted' | 'public',
) {
  const course = await getOwnedCourse(admin, ownerId, courseId)
  if (!course) return null
  const published = visibility !== 'private'
  const update = {
    visibility,
    status: published ? 'published' : 'preview',
    published_version: published ? course.current_version : null,
    published_at: published ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }
  const { data, error } = await admin.from('courses').update(update).eq('id', courseId).select('*').single()
  if (error) throw new Error(`Could not publish course: ${error.message}`)
  if (course.site_id) {
    await admin.from('sites').update({
      access: visibility === 'public' ? 'public' : 'private',
      updated_at: new Date().toISOString(),
    }).eq('id', course.site_id)
  }
  return data
}

export async function materializeCourseSite(
  admin: AdminClient,
  ownerId: string,
  courseId: string,
  files: Record<string, string>,
) {
  const course = await getOwnedCourse(admin, ownerId, courseId)
  if (!course) return null
  const project = courseProjectSchema.parse(course.project)
  let folderId = course.folder_id as string | null
  if (!folderId) {
    const { data: folder, error } = await admin.from('folders').insert({
      owner_id: ownerId,
      title: project.title,
      visibility: 'private',
    }).select('id').single()
    if (error || !folder) throw new Error(`Could not create course folder: ${error?.message ?? 'unknown error'}`)
    folderId = folder.id
  }
  if (!folderId) throw new Error('Course folder could not be resolved.')
  const resolvedFolderId = folderId
  const previousSettings = course.website_settings && typeof course.website_settings === 'object'
    ? course.website_settings as Record<string, unknown>
    : {}
  const { data: attachedSite } = course.site_id
    ? await admin
        .from('sites')
        .select('id, index_document_id')
        .eq('id', course.site_id)
        .maybeSingle()
    : { data: null }
  const { data: attachedPages } = course.site_id
    ? await admin
        .from('documents')
        .select('id, page_slug')
        .eq('site_id', course.site_id)
        .not('page_slug', 'is', null)
        .is('parent_document_id', null)
    : { data: [] }
  const attachedPageBySlug = new Map(
    (attachedPages ?? []).map((page: { id: string; page_slug: string }) => [page.page_slug, page.id]),
  )
  const homepageHtml = files['index.html'] ?? buildCourseHomepage(project)
  const existingHomeId = typeof attachedSite?.index_document_id === 'string'
    ? attachedSite.index_document_id
    : typeof previousSettings.home_document_id === 'string'
      ? previousSettings.home_document_id
      : null
  const homeDocument = existingHomeId
    ? (await replaceDocumentContent(admin, existingHomeId, homepageHtml, project.title), { id: existingHomeId })
    : await createDocumentFromApi(admin, homepageHtml, project.title, ownerId)
  await admin.from('documents').update({
    folder_id: resolvedFolderId,
    page_slug: 'index',
    page_position: 0,
    visibility: 'private',
  }).eq('id', homeDocument.id)

  if (project.website.delivery === 'single-document-tabs') {
    const { data: legacyDocuments, error: legacyDocumentsError } = await admin
      .from('documents')
      .select('id')
      .eq('folder_id', resolvedFolderId)
      .neq('id', homeDocument.id)
    if (legacyDocumentsError) {
      throw new Error(`Could not read legacy course pages: ${legacyDocumentsError.message}`)
    }
    const legacyDocumentIds = (legacyDocuments ?? []).map((document: { id: string }) => document.id)
    if (legacyDocumentIds.length) {
      const { error: detachError } = await admin
        .from('documents')
        .update({ folder_id: null, site_id: null, page_slug: null, visibility: 'private' })
        .in('id', legacyDocumentIds)
      if (detachError) throw new Error(`Could not detach legacy lesson pages: ${detachError.message}`)
    }
    const { error: clearLessonDocumentsError } = await admin
      .from('course_lessons')
      .update({ document_id: null, updated_at: new Date().toISOString() })
      .eq('course_id', courseId)
    if (clearLessonDocumentsError) {
      throw new Error(`Could not switch course lessons to tabbed delivery: ${clearLessonDocumentsError.message}`)
    }
  } else {
    let position = 10
    for (const courseModule of project.modules) {
      for (const lesson of courseModule.lessons) {
        const html = files[lesson.page]
        if (!html) throw new Error(`Uploaded course project is missing ${lesson.page}.`)
        const { data: existingLesson } = await admin
          .from('course_lessons')
          .select('id, document_id')
          .eq('course_id', courseId)
          .eq('logical_id', lesson.id)
          .single()
        if (!existingLesson) throw new Error(`Course lesson record is missing: ${lesson.id}.`)
        const existingDocumentId = attachedPageBySlug.get(lesson.slug) ?? existingLesson.document_id
        const document = existingDocumentId
          ? (await replaceDocumentContent(admin, existingDocumentId, html, lesson.title), { id: existingDocumentId })
          : await createDocumentFromApi(admin, html, lesson.title, ownerId)
        await admin.from('documents').update({
          folder_id: resolvedFolderId,
          page_slug: lesson.slug,
          page_position: position,
          visibility: 'private',
        }).eq('id', document.id)
        await admin.from('course_lessons').update({
          document_id: document.id,
          status: lesson.status === 'planned' ? 'authored' : lesson.status,
          updated_at: new Date().toISOString(),
        }).eq('id', existingLesson.id)
        position += 10
      }
    }
  }

  let siteResult = await publishSiteAsUser(admin, ownerId, resolvedFolderId, project.website.slug, {
    name: project.title,
    access: 'private',
  })
  if (!siteResult.ok && /taken/i.test(siteResult.error)) {
    siteResult = await publishSiteAsUser(admin, ownerId, resolvedFolderId, `${project.website.slug}-${courseId.slice(0, 6)}`, {
      name: project.title,
      access: 'private',
    })
  }
  if (!siteResult.ok) throw new Error(siteResult.error)
  await admin.from('sites').update({ index_document_id: homeDocument.id }).eq('id', siteResult.site.id)
  const websiteSettings = {
    ...previousSettings,
    home_document_id: homeDocument.id,
    site_slug: siteResult.site.slug,
    materialized_version: course.current_version,
  }
  const { error: updateError } = await admin.from('courses').update({
    folder_id: resolvedFolderId,
    site_id: siteResult.site.id,
    website_settings: websiteSettings,
    status: 'preview',
    visibility: 'private',
    updated_at: new Date().toISOString(),
  }).eq('id', courseId)
  if (updateError) throw new Error(`Could not attach course site: ${updateError.message}`)
  return {
    folderId: resolvedFolderId,
    siteId: siteResult.site.id,
    siteSlug: siteResult.site.slug,
    homepageDocumentId: homeDocument.id,
    access: 'private' as const,
  }
}

export async function loadOwnedVideo(admin: AdminClient, ownerId: string, compositionId: string) {
  const { data, error } = await admin
    .from('video_compositions')
    .select('*')
    .eq('id', compositionId)
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (error) throw new Error(`Could not read video: ${error.message}`)
  return data
}

export async function createVideoProjectVersion(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  input: {
    projectBundle: unknown
    composition: unknown
    audioManifest?: unknown
    captionManifest?: unknown
    qualityReport?: unknown
    sourceProvenance?: unknown
    generationHash?: string
    createdBy?: string
  },
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const composition = videoCompositionSchema.parse(input.composition)
  const validation = validateCompositionStatic(composition)
  if (!validation.ok) {
    throw new Error(`Composition validation failed: ${validation.findings.filter((finding) => finding.severity === 'error').map((finding) => finding.message).join('; ')}`)
  }
  const { data: previous } = await admin
    .from('video_project_versions')
    .select('id, version')
    .eq('composition_id', compositionId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle()
  const version = (previous?.version ?? 0) + 1
  const { data: record, error } = await admin
    .from('video_project_versions')
    .insert({
      composition_id: compositionId,
      version,
      parent_version_id: previous?.id ?? null,
      project_bundle: input.projectBundle,
      compiled_composition: composition,
      audio_manifest: input.audioManifest ?? composition.narration ?? null,
      caption_manifest: input.captionManifest ?? composition.captions ?? null,
      quality_report: input.qualityReport ?? validation,
      source_provenance: input.sourceProvenance ?? composition.authoring ?? {},
      generation_hash: input.generationHash ?? composition.authoring?.generationHash ?? null,
      created_by: input.createdBy?.slice(0, 100) || 'local-agent',
    })
    .select('*')
    .single()
  if (error || !record) throw new Error(`Could not create project version: ${error?.message ?? 'unknown error'}`)
  const { error: updateError } = await admin.from('video_compositions').update({
    version,
    current_project_version_id: record.id,
    composition,
    width: composition.width,
    height: composition.height,
    fps: composition.fps,
    duration_ms: composition.durationMs,
    validation_report: validation,
    updated_at: new Date().toISOString(),
  }).eq('id', compositionId)
  if (updateError) throw new Error(`Could not activate project version: ${updateError.message}`)
  return record
}

export async function rollbackVideoProjectVersion(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  versionId: string,
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const { data: version, error } = await admin
    .from('video_project_versions')
    .select('*')
    .eq('id', versionId)
    .eq('composition_id', compositionId)
    .maybeSingle()
  if (error) throw new Error(`Could not read project version: ${error.message}`)
  if (!version) return null
  const composition = videoCompositionSchema.parse(version.compiled_composition)
  const { error: updateError } = await admin.from('video_compositions').update({
    current_project_version_id: version.id,
    version: version.version,
    composition,
    width: composition.width,
    height: composition.height,
    fps: composition.fps,
    duration_ms: composition.durationMs,
    updated_at: new Date().toISOString(),
  }).eq('id', compositionId)
  if (updateError) throw new Error(`Could not roll back project version: ${updateError.message}`)
  return version
}

export async function updateStudioSelection(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  context: Record<string, unknown>,
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const selection = {
    ...context,
    compositionId,
    projectVersionId: video.current_project_version_id,
    capturedAt: new Date().toISOString(),
  }
  const { error } = await admin.from('video_compositions').update({
    generation_metadata: { ...(video.generation_metadata ?? {}), studio_context: selection },
    updated_at: new Date().toISOString(),
  }).eq('id', compositionId)
  if (error) throw new Error(`Could not save Studio selection: ${error.message}`)
  return selection
}

export async function createStudioEditRequest(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  instruction: string,
  selectionContext?: Record<string, unknown>,
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const context = selectionContext ?? video.generation_metadata?.studio_context ?? {}
  const { data, error } = await admin.from('video_edit_requests').insert({
    composition_id: compositionId,
    project_version_id: video.current_project_version_id,
    requested_by: ownerId,
    instruction: instruction.trim().slice(0, 4_000),
    selection_context: context,
  }).select('*').single()
  if (error) throw new Error(`Could not create edit request: ${error.message}`)
  return data
}

export async function upsertManualOverride(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  input: { sceneId: string; elementId: string; properties: Record<string, unknown> },
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const { data, error } = await admin.from('video_manual_overrides').upsert({
    composition_id: compositionId,
    project_version_id: video.current_project_version_id,
    scene_id: input.sceneId,
    element_id: input.elementId,
    properties: input.properties,
    created_by: ownerId,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'composition_id,project_version_id,scene_id,element_id' }).select('*').single()
  if (error) throw new Error(`Could not save manual override: ${error.message}`)
  return data
}

export async function upsertStudioDraft(
  admin: AdminClient,
  ownerId: string,
  compositionId: string,
  patch: Record<string, unknown>,
) {
  const video = await loadOwnedVideo(admin, ownerId, compositionId)
  if (!video) return null
  const { data: existing, error: readError } = await admin
    .from('video_studio_drafts')
    .select('*')
    .eq('composition_id', compositionId)
    .eq('owner_id', ownerId)
    .maybeSingle()
  if (readError) throw new Error(`Could not read Studio draft: ${readError.message}`)
  const projectPatch = mergeDraftPatch(
    existing?.project_patch && typeof existing.project_patch === 'object'
      ? existing.project_patch as Record<string, unknown>
      : {},
    patch,
  )
  const { data, error } = await admin.from('video_studio_drafts').upsert({
    composition_id: compositionId,
    owner_id: ownerId,
    base_version_id: video.current_project_version_id,
    project_patch: projectPatch,
    revision: (existing?.revision ?? 0) + 1,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'composition_id,owner_id' }).select('*').single()
  if (error) throw new Error(`Could not save Studio draft: ${error.message}`)
  return data
}

export function parseCourseProject(value: unknown): CourseProject {
  return courseProjectSchema.parse(value)
}

function mergeDraftPatch(
  current: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const output = { ...current }
  for (const [key, value] of Object.entries(patch)) {
    const previous = output[key]
    output[key] = (
      previous && value
      && typeof previous === 'object' && !Array.isArray(previous)
      && typeof value === 'object' && !Array.isArray(value)
    )
      ? mergeDraftPatch(previous as Record<string, unknown>, value as Record<string, unknown>)
      : value
  }
  return output
}

function buildCourseHomepage(project: CourseProject) {
  const modules = project.modules.map((module) => (
    `<section><h2>${escapeHtml(module.title)}</h2><p>${escapeHtml(module.summary)}</p><ol>${module.lessons.map((lesson) => `<li><a href="${escapeHtml(lesson.slug)}">${escapeHtml(lesson.title)}</a></li>`).join('')}</ol></section>`
  )).join('')
  return `<main><p>PRIVATE COURSE PREVIEW</p><h1>${escapeHtml(project.title)}</h1><p>${escapeHtml(project.description)}</p>${modules}</main>`
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

import { randomUUID } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { applyStructuralOp } from '@html-docs/editor/mutations'
import { validateCompositionStatic } from '@html-docs/html-video/validate'
import {
  videoCompositionSchema,
  type ValidationReport,
  type VideoCaptionTrack,
  type VideoChapter,
  type VideoComposition,
} from '@html-docs/html-video/types'
import { createAdminClient } from '@/lib/supabase/admin'
import type { RegionMutationResult } from '@/lib/actions/documents'
import { getVideoShareUrl } from '@/lib/share-url'

const VIDEO_BUCKET = 'doc-videos'
const MAX_PROMPT_CHARS = 4_000

export interface PrepareLocalHtmlVideoInput {
  documentId?: string | null
  kind?: 'standalone' | 'document' | 'lesson'
  projectId?: string
  prompt: string
  composition: unknown
  afterRegionKey?: string | null
  replaceRegionKey?: string | null
  title?: string
  quality?: 'draft' | 'standard' | 'high'
  provider?: 'codex' | 'claude' | 'other-local-agent'
  model?: string
}

export interface LocalHtmlVideoUploadTarget {
  path: string
  token: string
}

export interface PrepareLocalHtmlVideoResult {
  compositionId: string
  renderId: string
  bucket: string
  supabaseUrl: string
  supabaseAnonKey: string
  video: LocalHtmlVideoUploadTarget
  poster: LocalHtmlVideoUploadTarget
  validationReport: ValidationReport
}

export interface CompleteLocalHtmlVideoInput {
  documentId?: string | null
  compositionId: string
  renderId: string
  authenticatedUserId: string
  frameCount?: number
  fileSizeBytes?: number
}

export interface CompleteLocalHtmlVideoResult {
  title: string
  videoUrl: string
  posterUrl: string
  shareUrl: string
  insertion?: Extract<RegionMutationResult, { ok: true }>
}

/**
 * Register a composition rendered by a user's local Codex/Claude session and
 * issue one-use Supabase upload tokens. No model, Chromium, FFmpeg, or media
 * bytes pass through the Next/Vercel process.
 */
export async function prepareLocalHtmlVideoUpload(
  input: PrepareLocalHtmlVideoInput,
  authenticatedUserId: string,
): Promise<PrepareLocalHtmlVideoResult> {
  const prompt = input.prompt?.trim() ?? ''
  if (!prompt) throw new Error('Describe the video you want to create.')
  if (prompt.length > MAX_PROMPT_CHARS) throw new Error('Video brief is too long.')

  const composition = videoCompositionSchema.parse(input.composition)
  const supportedSize = (
    (composition.width === 1280 && composition.height === 720) ||
    (composition.width === 720 && composition.height === 1280) ||
    (composition.width === 1080 && composition.height === 1080)
  )
  if (!supportedSize) throw new Error('Use landscape 1280×720, portrait 720×1280, or square 1080×1080.')
  if (composition.fps !== 30) throw new Error('HTML Docs videos must use 30 fps.')
  if (composition.durationMs < 3_000) throw new Error('HTML Docs videos must be at least 3 seconds long.')
  const validationReport = validateCompositionStatic(composition)
  if (!validationReport.ok) {
    throw new Error(
      `Composition validation failed: ${validationReport.findings
        .filter((finding) => finding.severity === 'error')
        .map((finding) => finding.message)
        .join(' ')}`,
    )
  }

  const admin = createAdminClient()
  const placement = input.documentId
    ? await loadOwnedDocument(admin, input.documentId, authenticatedUserId, input.afterRegionKey)
    : null
  const document = placement?.document ?? null
  const anchorRegionKey = placement?.anchorRegionKey ?? null
  await ensureVideoBucket(admin)

  let existingProject: {
    id: string
    share_code: string
    version: number
    generation_metadata: Record<string, unknown> | null
  } | null = null
  if (input.projectId) {
    let query = admin.from('video_compositions')
        .select('id, share_code, version, generation_metadata')
        .eq('id', input.projectId)
        .eq('owner_id', authenticatedUserId)
    query = document ? query.eq('document_id', document.id) : query.is('document_id', null)
    const { data } = await query.maybeSingle()
    existingProject = data
  }
  if (input.projectId && !existingProject) throw new Error('The persistent video production project was not found.')
  const compositionId = existingProject?.id ?? randomUUID()
  const shareCode = existingProject?.share_code ?? randomUUID().replaceAll('-', '').slice(0, 10)
  const renderId = randomUUID()
  const title = (input.title?.trim() || composition.title).slice(0, 200)
  const storageOwner = document?.id ?? authenticatedUserId
  const videoStoragePath = `${storageOwner}/${compositionId}/${renderId}.mp4`
  const posterStoragePath = `${storageOwner}/${compositionId}/${renderId}.png`

  const compositionRecord = {
    title,
    prompt,
    status: 'validating',
    version: existingProject?.version ?? 1,
    width: composition.width,
    height: composition.height,
    fps: composition.fps,
    duration_ms: composition.durationMs,
    composition,
    provider: input.provider ?? 'other-local-agent',
    model: input.model?.slice(0, 200) || null,
    validation_report: validationReport,
    generation_metadata: {
      ...(existingProject?.generation_metadata ?? {}),
      execution: 'local-agent',
      anchor_region_key: anchorRegionKey,
      replace_region_key: input.replaceRegionKey ?? null,
    },
  }
  const { error: compositionError } = existingProject
    ? await admin.from('video_compositions').update(compositionRecord).eq('id', compositionId)
    : await admin.from('video_compositions').insert({
        id: compositionId,
        share_code: shareCode,
        document_id: document?.id ?? null,
        owner_id: authenticatedUserId,
        kind: input.kind ?? (document ? 'document' : 'standalone'),
        ...compositionRecord,
      })
  if (compositionError) {
    throw new Error(`Could not create video composition: ${compositionError.message}`)
  }

  const { data: previousVersion } = await admin.from('video_project_versions')
    .select('id, version')
    .eq('composition_id', compositionId)
    .order('version', { ascending: false })
    .limit(1)
    .maybeSingle()
  const projectVersionNumber = (previousVersion?.version ?? 0) + 1
  const { data: projectVersion, error: versionError } = await admin.from('video_project_versions').insert({
    composition_id: compositionId,
    version: projectVersionNumber,
    parent_version_id: previousVersion?.id ?? null,
    project_bundle: {
      kind: 'compiled-html-video-project',
      authoring_version: composition.authoring?.projectVersion ?? 1,
      composition_id: composition.id,
    },
    compiled_composition: composition,
    audio_manifest: composition.narration ?? null,
    caption_manifest: composition.captions ?? null,
    quality_report: validationReport,
    source_provenance: composition.authoring ?? {},
    generation_hash: composition.authoring?.generationHash ?? null,
    created_by: input.provider ?? 'other-local-agent',
  }).select('id').single()
  if (versionError || !projectVersion) {
    if (existingProject) await admin.from('video_compositions').update({ status: 'failed', error_message: versionError?.message ?? 'Could not version project.' }).eq('id', compositionId)
    else await admin.from('video_compositions').delete().eq('id', compositionId)
    throw new Error(`Could not create immutable video project version: ${versionError?.message ?? 'unknown error'}`)
  }
  const { error: activateVersionError } = await admin.from('video_compositions').update({
    current_project_version_id: projectVersion.id,
    version: projectVersionNumber,
  }).eq('id', compositionId)
  if (activateVersionError) {
    if (!existingProject) await admin.from('video_compositions').delete().eq('id', compositionId)
    throw new Error(`Could not activate video project version: ${activateVersionError.message}`)
  }

  const { error: renderError } = await admin.from('video_renders').insert({
    id: renderId,
    composition_id: compositionId,
    composition_version: projectVersionNumber,
    status: 'uploading',
    format: 'mp4',
    quality: input.quality ?? 'standard',
    width: composition.width,
    height: composition.height,
    fps: composition.fps,
    duration_ms: composition.durationMs,
    output_storage_path: videoStoragePath,
    poster_storage_path: posterStoragePath,
    render_log: { execution: 'local-agent' },
  })
  if (renderError) {
    if (existingProject) await admin.from('video_compositions').update({ status: 'failed', error_message: renderError.message }).eq('id', compositionId)
    else await admin.from('video_compositions').delete().eq('id', compositionId)
    throw new Error(`Could not create video render record: ${renderError.message}`)
  }

  try {
    const [videoUpload, posterUpload] = await Promise.all([
      admin.storage.from(VIDEO_BUCKET).createSignedUploadUrl(videoStoragePath),
      admin.storage.from(VIDEO_BUCKET).createSignedUploadUrl(posterStoragePath),
    ])
    if (videoUpload.error || !videoUpload.data) {
      throw new Error(`Could not authorize video upload: ${videoUpload.error?.message ?? 'unknown error'}`)
    }
    if (posterUpload.error || !posterUpload.data) {
      throw new Error(`Could not authorize poster upload: ${posterUpload.error?.message ?? 'unknown error'}`)
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !supabaseAnonKey) throw new Error('Supabase public upload configuration is missing.')

    return {
      compositionId,
      renderId,
      bucket: VIDEO_BUCKET,
      supabaseUrl,
      supabaseAnonKey,
      video: { path: videoStoragePath, token: videoUpload.data.token },
      poster: { path: posterStoragePath, token: posterUpload.data.token },
      validationReport,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not prepare local upload.'
    await admin.from('video_renders').update({ status: 'failed', error_message: message }).eq('id', renderId)
    await admin.from('video_compositions').update({ status: 'failed', error_message: message }).eq('id', compositionId)
    throw error
  }
}

/** Verify local uploads, finalize immutable records, and insert the video. */
export async function completeLocalHtmlVideoUpload(
  input: CompleteLocalHtmlVideoInput,
): Promise<CompleteLocalHtmlVideoResult> {
  const admin = createAdminClient()
  const { data: composition, error: compositionError } = await admin
    .from('video_compositions')
    .select('id, document_id, owner_id, kind, title, share_code, generation_metadata, current_project_version_id')
    .eq('id', input.compositionId)
    .maybeSingle()
  if (compositionError || !composition) throw new Error('Video composition not found.')
  if ((composition.document_id ?? null) !== (input.documentId ?? null)) {
    throw new Error('Video placement does not match this completion request.')
  }
  if (composition.owner_id !== input.authenticatedUserId) throw new Error('Only the document owner can complete this video.')

  const { data: render, error: renderError } = await admin
    .from('video_renders')
    .select('id, output_storage_path, poster_storage_path, status, render_log')
    .eq('id', input.renderId)
    .eq('composition_id', input.compositionId)
    .single()
  if (renderError || !render) throw new Error('Video render not found.')
  if (render.status === 'complete') throw new Error('This video render has already been completed.')
  if (!render.output_storage_path || !render.poster_storage_path) throw new Error('Video upload paths are missing.')

  await assertStorageObjectExists(admin, render.output_storage_path)
  await assertStorageObjectExists(admin, render.poster_storage_path)

  const videoUrl = admin.storage.from(VIDEO_BUCKET).getPublicUrl(render.output_storage_path).data.publicUrl
  const posterUrl = admin.storage.from(VIDEO_BUCKET).getPublicUrl(render.poster_storage_path).data.publicUrl
  const shareUrl = getVideoShareUrl(composition.share_code)
  let insertion: Extract<RegionMutationResult, { ok: true }> | undefined
  if (input.documentId) {
    const anchorRegionKey = typeof composition.generation_metadata?.anchor_region_key === 'string'
      ? composition.generation_metadata.anchor_region_key
      : null
    const { anchorRegionKey: resolvedAnchor } = await loadOwnedDocument(
      admin,
      input.documentId,
      input.authenticatedUserId,
      anchorRegionKey,
    )
    const replaceRegionKey = typeof composition.generation_metadata?.replace_region_key === 'string'
      ? composition.generation_metadata.replace_region_key
      : null
    const inserted = replaceRegionKey
      ? await replaceVideoRegion(admin, input.documentId, replaceRegionKey, videoUrl)
      : await insertVideoBlock(admin, input.documentId, resolvedAnchor, videoUrl)
    if (!inserted.ok) throw new Error(inserted.error)
    if (!inserted.mediaRegionKey) throw new Error('Video block was inserted without a media region key.')
    insertion = inserted

    const videoBlockHtml =
      `<html-video data-project-id="${input.compositionId}" data-render-id="${input.renderId}" ` +
      `data-share-code="${escapeHtmlAttribute(composition.share_code)}" data-player-url="${escapeHtmlAttribute(`${shareUrl}?embed=1`)}" ` +
      `contenteditable="false" style="display:block;width:100%">` +
      `<video src="${escapeHtmlAttribute(videoUrl)}" poster="${escapeHtmlAttribute(posterUrl)}" ` +
      `data-html-video-id="${input.compositionId}" data-html-video-render-id="${input.renderId}" ` +
      `controls playsinline preload="metadata" ` +
      `style="display:block;width:100%;height:auto;border-radius:12px;background:#111"></video>` +
      `</html-video>`
    const { error: regionError } = await admin
      .from('editable_regions')
      .update({ content: videoBlockHtml, updated_at: new Date().toISOString() })
      .eq('document_id', input.documentId)
      .eq('region_key', inserted.mediaRegionKey)
    if (regionError) throw new Error(`Could not attach video metadata: ${regionError.message}`)
  }

  const completedAt = new Date().toISOString()
  await admin.from('video_renders').update({
    status: 'complete',
    output_url: videoUrl,
    poster_url: posterUrl,
    file_size_bytes: input.fileSizeBytes ?? null,
    completed_at: completedAt,
    render_log: {
      ...(render.render_log ?? {}),
      frameCount: input.frameCount ?? null,
    },
  }).eq('id', input.renderId)
  await admin.from('video_compositions').update({ status: 'ready', updated_at: completedAt }).eq('id', input.compositionId)
  await admin.from('video_edit_requests').update({
    status: 'complete',
    result_version_id: composition.current_project_version_id,
    completed_at: completedAt,
  }).eq('composition_id', input.compositionId).in('status', ['open', 'in_progress'])

  return {
    title: composition.title,
    videoUrl,
    posterUrl,
    shareUrl: getVideoShareUrl(composition.share_code),
    insertion,
  }
}

export interface SharedHtmlVideo {
  compositionId: string
  shareCode: string
  title: string
  videoUrl: string
  posterUrl: string | null
  width: number
  height: number
  durationMs: number
  hasLiveComposition: boolean
  composition?: VideoComposition
  captions?: VideoCaptionTrack
  chapters?: VideoChapter[]
}

/** Resolve a public player code without exposing the source document. */
export async function getSharedHtmlVideoByCode(code: string): Promise<SharedHtmlVideo | null> {
  if (!/^[a-f0-9]{10}$/i.test(code)) return null
  const admin = createAdminClient()
  const { data: composition, error: compositionError } = await admin
    .from('video_compositions')
    .select('id, share_code, title, width, height, duration_ms, composition')
    .eq('share_code', code.toLowerCase())
    .eq('status', 'ready')
    .maybeSingle()
  if (compositionError || !composition) return null

  const { data: render, error: renderError } = await admin
    .from('video_renders')
    .select('output_url, poster_url')
    .eq('composition_id', composition.id)
    .eq('status', 'complete')
    .not('output_url', 'is', null)
    .order('completed_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (renderError || !render?.output_url) return null

  const parsed = videoCompositionSchema.safeParse(composition.composition)
  const liveComposition = parsed.success && validateCompositionStatic(parsed.data).ok ? parsed.data : undefined
  return {
    compositionId: composition.id,
    shareCode: composition.share_code,
    title: composition.title,
    videoUrl: render.output_url,
    posterUrl: render.poster_url,
    width: composition.width,
    height: composition.height,
    durationMs: composition.duration_ms,
    hasLiveComposition: Boolean(liveComposition),
    composition: liveComposition,
    captions: liveComposition?.captions,
    chapters: liveComposition?.chapters,
  }
}

async function replaceVideoRegion(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  regionKey: string,
  videoUrl: string,
): Promise<RegionMutationResult> {
  const [{ data: document }, { data: region }] = await Promise.all([
    admin.from('documents').select('html_content').eq('id', documentId).single(),
    admin.from('editable_regions').select('content').eq('document_id', documentId).eq('region_key', regionKey).single(),
  ])
  if (!document || !region) throw new Error('The video region to replace was not found.')
  if (!/<video\b/i.test(region.content)) throw new Error('The replacement target is not a video region.')
  return {
    ok: true,
    newHtml: document.html_content,
    newRegionKey: regionKey,
    newRegionContent: `<video src="${escapeHtmlAttribute(videoUrl)}"></video>`,
    mediaRegionKey: regionKey,
  }
}

async function loadOwnedDocument(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  authenticatedUserId: string,
  requestedAnchor?: string | null,
) {
  const { data: document, error } = await admin
    .from('documents')
    .select('id, owner_id, title, html_content')
    .eq('id', documentId)
    .single()
  if (error || !document) throw new Error('Document not found.')
  if (document.owner_id !== authenticatedUserId) throw new Error('Only the document owner can generate videos.')

  const regions = await fetchAllVideoRegions(admin, documentId)
  if (!regions.length) throw new Error('The document has no editable content to anchor the video after.')
  const keys = new Set(regions.map((region) => region.region_key))
  const shellOrder = [...document.html_content.matchAll(/\{\{([^{}]+)\}\}/g)]
    .map((match) => match[1])
    .filter((key, index, all) => keys.has(key) && all.indexOf(key) === index)
  const anchorRegionKey = requestedAnchor && keys.has(requestedAnchor)
    ? requestedAnchor
    : shellOrder.at(-1) ?? regions.at(-1)!.region_key
  return { document, anchorRegionKey }
}

async function insertVideoBlock(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  afterRegionKey: string,
  videoUrl: string,
): Promise<RegionMutationResult> {
  const { data: currentDocument, error: loadError } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .single()
  if (loadError || !currentDocument) throw new Error('Could not reload the document before inserting the video.')

  const mutation = applyStructuralOp(currentDocument.html_content, {
    kind: 'insertBlockAfter',
    afterRegionKey,
    blockTypeId: 'video',
    mediaUrl: videoUrl,
  })
  if (!mutation.ok) return mutation

  const { error: shellError } = await admin
    .from('documents')
    .update({ html_content: mutation.newHtml, updated_at: new Date().toISOString() })
    .eq('id', documentId)
  if (shellError) throw new Error(`Could not insert the video block: ${shellError.message}`)

  const rows = Object.entries(mutation.insertRegions).map(([region_key, content]) => ({
    document_id: documentId,
    region_key,
    content,
  }))
  if (rows.length) {
    const { error: rowsError } = await admin.from('editable_regions').insert(rows)
    if (rowsError) throw new Error(`Could not create the video region: ${rowsError.message}`)
  }
  revalidateTag(`doc:${documentId}`, { expire: 0 })

  return {
    ok: true,
    newHtml: mutation.newHtml,
    newRegionKey: mutation.newRegionKey,
    newRegionContent: mutation.newRegionContent,
    mediaRegionKey: mutation.mediaRegionKey,
  }
}

async function fetchAllVideoRegions(admin: ReturnType<typeof createAdminClient>, documentId: string) {
  const pageSize = 1000
  const all: Array<{ region_key: string; content: string }> = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await admin
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + pageSize - 1)
    if (error) throw new Error(`Could not load document content: ${error.message}`)
    if (!data?.length) break
    all.push(...data)
    if (data.length < pageSize) break
  }
  return all
}

async function assertStorageObjectExists(admin: ReturnType<typeof createAdminClient>, path: string) {
  const slash = path.lastIndexOf('/')
  const directory = path.slice(0, slash)
  const filename = path.slice(slash + 1)
  const { data, error } = await admin.storage.from(VIDEO_BUCKET).list(directory, { search: filename, limit: 10 })
  if (error || !data?.some((entry) => entry.name === filename)) {
    throw new Error(`Local upload is incomplete: ${filename} was not found.`)
  }
}

async function ensureVideoBucket(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.storage.getBucket(VIDEO_BUCKET)
  if (data) return
  const { error } = await admin.storage.createBucket(VIDEO_BUCKET, {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
    allowedMimeTypes: ['video/mp4', 'image/png'],
  })
  if (error) {
    const retry = await admin.storage.getBucket(VIDEO_BUCKET)
    if (!retry.data) throw new Error(`Could not create video storage bucket: ${error.message}`)
  }
}

function escapeHtmlAttribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

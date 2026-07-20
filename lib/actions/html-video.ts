import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'
import {
  captureSnapshots,
  getSampleTimes,
  renderComposition,
  validateCompositionStatic,
  videoCompositionSchema,
  type ValidationReport,
  type VideoComposition,
} from '@html-docs/html-video'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidateTag } from 'next/cache'
import type { RegionMutationResult } from '@/lib/actions/documents'
import { applyStructuralOp } from '@html-docs/editor/mutations'

const VIDEO_BUCKET = 'doc-videos'
const MAX_PROMPT_CHARS = 4_000
const MAX_CONTEXT_CHARS = 30_000
const MAX_REPAIR_PASSES = 2

export interface GenerateHtmlVideoInput {
  documentId: string
  prompt: string
  afterRegionKey?: string | null
  title?: string
  aspectRatio?: 'landscape' | 'portrait' | 'square'
  durationSeconds?: number
  quality?: 'draft' | 'standard' | 'high'
}

export interface GenerateHtmlVideoResult {
  compositionId: string
  renderId: string
  title: string
  videoUrl: string
  posterUrl: string
  validationReport: ValidationReport
  insertion: Extract<RegionMutationResult, { ok: true }>
}

type ProviderResult = {
  text: string
  provider: 'openai' | 'claude' | 'openai-compatible'
  model: string
}

type VideoRegion = { region_key: string; content: string }

/**
 * End-to-end v1 authoring path: model-authored deterministic composition,
 * static + browser validation, local/container render, Supabase upload, and
 * an atomic <video> block inserted into the document.
 *
 * Rendering is intentionally synchronous in v1. The same package API is
 * worker-safe, so moving this call behind a queue does not change composition
 * records or document embedding.
 */
export async function generateAndInsertHtmlVideoForUser(
  input: GenerateHtmlVideoInput,
  authenticatedUserId: string,
): Promise<GenerateHtmlVideoResult> {
  const prompt = input.prompt?.trim() ?? ''
  if (!prompt) throw new Error('Describe the video you want to create.')
  if (prompt.length > MAX_PROMPT_CHARS) throw new Error('Video brief is too long.')

  const durationSeconds = Math.min(15, Math.max(3, input.durationSeconds ?? 8))
  const dimensions = dimensionsFor(input.aspectRatio ?? 'landscape')
  const { user, document, context, anchorRegionKey } = await loadAuthoringContext(
    input.documentId,
    authenticatedUserId,
    input.afterRegionKey,
  )
  const admin = createAdminClient()
  await ensureVideoBucket(admin)
  const title = (input.title?.trim() || `Motion: ${prompt.slice(0, 72)}`).slice(0, 200)
  const compositionId = randomUUID()
  let renderId: string | null = null

  const { error: insertError } = await admin.from('video_compositions').insert({
    id: compositionId,
    document_id: document.id,
    owner_id: user.id,
    title,
    prompt,
    status: 'generating',
    version: 1,
    width: dimensions.width,
    height: dimensions.height,
    fps: 30,
    duration_ms: durationSeconds * 1000,
  })
  if (insertError) throw new Error(`Could not create video composition: ${insertError.message}`)

  let composition: VideoComposition | null = null
  let providerMeta: Pick<ProviderResult, 'provider' | 'model'> | null = null
  let validationReport: ValidationReport = { ok: false, findings: [], sampledTimesMs: [] }
  try {
    let repairContext = ''
    for (let pass = 0; pass <= MAX_REPAIR_PASSES; pass += 1) {
      const generated = await authorComposition({
        prompt,
        title,
        context,
        documentTitle: document.title,
        width: dimensions.width,
        height: dimensions.height,
        durationMs: durationSeconds * 1000,
        repairContext,
        existing: composition,
      })
      providerMeta = { provider: generated.provider, model: generated.model }
      composition = parseCompositionResponse(generated.text, {
        title,
        width: dimensions.width,
        height: dimensions.height,
        durationMs: durationSeconds * 1000,
      })
      validationReport = validateCompositionStatic(composition)
      if (!validationReport.ok) {
        repairContext = validationReport.findings
          .filter((finding) => finding.severity === 'error')
          .map((finding) => `${finding.code}: ${finding.message}`)
          .join('\n')
        continue
      }

      try {
        const sampleTimes = getSampleTimes(composition).slice(0, 8)
        const determinismTime = Math.floor(composition.durationMs * 0.6)
        const snapshots = await captureSnapshots(composition, [...sampleTimes, determinismTime, determinismTime])
        const first = snapshots.at(-2)?.png
        const second = snapshots.at(-1)?.png
        if (!first || !second || !first.equals(second)) {
          throw new Error('Repeated seeks to the same timestamp produced different pixels.')
        }
        validationReport = { ...validationReport, sampledTimesMs: sampleTimes }
        break
      } catch (error) {
        validationReport = {
          ok: false,
          sampledTimesMs: getSampleTimes(composition),
          findings: [
            ...validationReport.findings,
            {
              code: 'browser_validation',
              severity: 'error',
              message: error instanceof Error ? error.message : 'Browser validation failed.',
            },
          ],
        }
        repairContext = `Browser validation failed: ${validationReport.findings.at(-1)?.message}`
      }
    }

    if (!composition || !validationReport.ok) {
      throw new Error(
        `The generated composition did not pass validation: ${validationReport.findings.map((finding) => finding.message).join(' ')}`,
      )
    }

    await admin
      .from('video_compositions')
      .update({
        status: 'validating',
        composition,
        provider: providerMeta?.provider,
        model: providerMeta?.model,
        validation_report: validationReport,
        updated_at: new Date().toISOString(),
      })
      .eq('id', compositionId)

    renderId = randomUUID()
    const { error: renderInsertError } = await admin.from('video_renders').insert({
      id: renderId,
      composition_id: compositionId,
      composition_version: 1,
      status: 'rendering',
      format: 'mp4',
      quality: input.quality ?? 'standard',
      width: composition.width,
      height: composition.height,
      fps: composition.fps,
      duration_ms: composition.durationMs,
    })
    if (renderInsertError) throw new Error(`Could not create render job: ${renderInsertError.message}`)

    const workingDir = await mkdtemp(join(tmpdir(), 'html-docs-video-'))
    try {
      const outputPath = join(workingDir, `${renderId}.mp4`)
      const result = await renderComposition(composition, {
        outputPath,
        quality: input.quality ?? 'standard',
      })
      const poster = (await captureSnapshots(composition, [Math.floor(composition.durationMs * 0.6)]))[0].png
      const outputBytes = await readFile(outputPath)
      const videoStoragePath = `${document.id}/${compositionId}/${renderId}.mp4`
      const posterStoragePath = `${document.id}/${compositionId}/${renderId}.png`

      await admin.from('video_renders').update({ status: 'uploading' }).eq('id', renderId)
      await uploadBytes(videoStoragePath, outputBytes, 'video/mp4')
      await uploadBytes(posterStoragePath, poster, 'image/png')
      const videoUrl = admin.storage.from(VIDEO_BUCKET).getPublicUrl(videoStoragePath).data.publicUrl
      const posterUrl = admin.storage.from(VIDEO_BUCKET).getPublicUrl(posterStoragePath).data.publicUrl

      await admin
        .from('video_renders')
        .update({
          status: 'complete',
          output_storage_path: videoStoragePath,
          poster_storage_path: posterStoragePath,
          output_url: videoUrl,
          poster_url: posterUrl,
          file_size_bytes: result.bytes,
          completed_at: new Date().toISOString(),
          render_log: { frameCount: result.frameCount },
        })
        .eq('id', renderId)
      await admin
        .from('video_compositions')
        .update({ status: 'ready', updated_at: new Date().toISOString() })
        .eq('id', compositionId)

      const insertion = await insertVideoBlock(
        admin,
        document.id,
        anchorRegionKey,
        videoUrl,
      )
      if (!insertion.ok) throw new Error(insertion.error)
      if (!insertion.mediaRegionKey) throw new Error('Video block was inserted without a media region key.')
      const videoBlockHtml =
        `<video src="${escapeHtmlAttribute(videoUrl)}" poster="${escapeHtmlAttribute(posterUrl)}" ` +
        `data-html-video-id="${compositionId}" data-html-video-render-id="${renderId}" ` +
        `controls playsinline preload="metadata" contenteditable="false" ` +
        `style="display:block;width:100%;height:auto;border-radius:12px;background:#111"></video>`
      const { error: regionUpdateError } = await admin
        .from('editable_regions')
        .update({ content: videoBlockHtml, updated_at: new Date().toISOString() })
        .eq('document_id', document.id)
        .eq('region_key', insertion.mediaRegionKey)
      if (regionUpdateError) throw new Error(`Could not attach video metadata: ${regionUpdateError.message}`)

      return {
        compositionId,
        renderId,
        title: composition.title,
        videoUrl,
        posterUrl,
        validationReport,
        insertion,
      }
    } finally {
      await rm(workingDir, { recursive: true, force: true })
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Video generation failed.'
    if (renderId) {
      await admin
        .from('video_renders')
        .update({
          status: 'failed',
          error_message: message,
          completed_at: new Date().toISOString(),
        })
        .eq('id', renderId)
    }
    await admin
      .from('video_compositions')
      .update({
        status: 'failed',
        composition: composition ?? null,
        provider: providerMeta?.provider,
        model: providerMeta?.model,
        validation_report: validationReport,
        error_message: message,
        updated_at: new Date().toISOString(),
      })
      .eq('id', compositionId)
    throw new Error(message)
  }

  async function uploadBytes(path: string, bytes: Buffer, contentType: string) {
    const { error } = await admin.storage.from(VIDEO_BUCKET).upload(path, bytes, {
      contentType,
      upsert: false,
      cacheControl: 'public, max-age=31536000, immutable',
    })
    if (error) throw new Error(`Video storage upload failed: ${error.message}`)
  }
}

async function loadAuthoringContext(
  documentId: string,
  authenticatedUserId: string,
  requestedAnchor?: string | null,
) {
  const admin = createAdminClient()
  const { data: document, error } = await admin
    .from('documents')
    .select('id, owner_id, title, html_content')
    .eq('id', documentId)
    .single()
  if (error || !document) throw new Error('Document not found.')
  if (document.owner_id !== authenticatedUserId) {
    throw new Error('Only the document owner can generate videos.')
  }

  const regions = await fetchAllVideoRegions(admin, documentId)
  if (!regions.length) throw new Error('The document has no editable content to anchor the video after.')
  const keys = new Set(regions.map((region) => region.region_key))
  const regionByKey = new Map(regions.map((region) => [region.region_key, region]))
  const shellOrder = [...document.html_content.matchAll(/\{\{([^{}]+)\}\}/g)]
    .map((match) => match[1])
    .filter((key, index, all) => keys.has(key) && all.indexOf(key) === index)
  const shellKeys = new Set(shellOrder)
  const orderedRegions = [
    ...shellOrder.map((key) => regionByKey.get(key)!),
    ...regions.filter((region) => !shellKeys.has(region.region_key)),
  ]
  const anchorRegionKey = requestedAnchor && keys.has(requestedAnchor)
    ? requestedAnchor
    : orderedRegions.at(-1)!.region_key
  const context = orderedRegions
    .map((region) => stripHtml(region.content))
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_CONTEXT_CHARS)
  return { user: { id: authenticatedUserId }, document, context, anchorRegionKey }
}

async function insertVideoBlock(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  afterRegionKey: string,
  videoUrl: string,
): Promise<RegionMutationResult> {
  // Rendering may take minutes and collaborators can edit during that time.
  // Re-read the current shell immediately before the structural mutation so
  // a video insert never overwrites changes made while frames were encoding.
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

async function fetchAllVideoRegions(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
): Promise<VideoRegion[]> {
  const pageSize = 1000
  const all: VideoRegion[] = []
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

async function authorComposition(input: {
  prompt: string
  title: string
  documentTitle: string
  context: string
  width: number
  height: number
  durationMs: number
  repairContext: string
  existing: VideoComposition | null
}): Promise<ProviderResult> {
  const provider = (process.env.VIDEO_AUTHOR_PROVIDER ?? 'openai').toLowerCase()
  const system = compositionSystemPrompt(input)
  const user = input.repairContext && input.existing
    ? `Repair this composition. Return the full corrected JSON object only.\n\nFindings:\n${input.repairContext}\n\nComposition:\n${JSON.stringify(input.existing)}`
    : `Create the video composition described below. Return one JSON object only.\n\nVideo brief: ${input.prompt}\n\nDocument title: ${input.documentTitle}\n\nDocument context:\n${input.context}`

  if (provider === 'claude') {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is required for Claude video authoring.')
    const model = process.env.VIDEO_AUTHOR_MODEL || process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5'
    const client = new Anthropic({ apiKey })
    const response = await client.messages.create({
      model,
      max_tokens: 12_000,
      system,
      messages: [{ role: 'user', content: user }],
    })
    const text = response.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n')
    return { text, provider: 'claude', model }
  }

  const customBaseUrl = process.env.VIDEO_AUTHOR_BASE_URL?.trim().replace(/\/$/, '')
  const apiKey = process.env.VIDEO_AUTHOR_API_KEY || process.env.OPENAI_API_KEY
  if (!apiKey && !customBaseUrl) throw new Error('OPENAI_API_KEY is required for OpenAI video authoring.')
  const model = process.env.VIDEO_AUTHOR_MODEL || process.env.OPENAI_MODEL || 'gpt-5.5'
  const response = await fetch(`${customBaseUrl || 'https://api.openai.com/v1'}/chat/completions`, {
    method: 'POST',
    headers: {
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      // OpenAI's JSON mode is reliable. Custom OpenAI-compatible servers
      // vary, so the strict system prompt is the portable contract there.
      ...(!customBaseUrl ? { response_format: { type: 'json_object' } } : {}),
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  })
  if (!response.ok) throw new Error(`Video authoring failed (${response.status}): ${await response.text()}`)
  const body = await response.json() as { choices?: Array<{ message?: { content?: string } }> }
  return {
    text: body.choices?.[0]?.message?.content ?? '',
    provider: customBaseUrl ? 'openai-compatible' : 'openai',
    model,
  }
}

function compositionSystemPrompt(input: {
  title: string
  width: number
  height: number
  durationMs: number
}) {
  return `You are an expert motion designer who writes deterministic HTML-video compositions.
Return ONLY a JSON object matching this exact shape:
{"version":1,"id":"lowercase-id","title":"...","width":${input.width},"height":${input.height},"fps":30,"durationMs":${input.durationMs},"html":"...","css":"...","script":"...","variables":[],"assets":[],"scenes":[{"id":"scene-1","label":"...","startMs":0,"durationMs":${input.durationMs},"track":0}]}

Hard rules:
- Use exactly ${input.width}x${input.height}, 30 fps, and ${input.durationMs}ms.
- HTML is body content only. No script, iframe, form, link, base, object, embed, remote URL, or external dependency.
- CSS must fully size the visuals inside #html-video-root. Prefer inline SVG and CSS shapes.
- Script MUST assign window.__HTML_VIDEO__={mount?,renderFrame(context)} synchronously.
- renderFrame receives {root,timeMs,progress,variables,width,height,durationMs,fps} and must derive every visual property solely from timeMs.
- Use window.HtmlVideoRuntime helpers: clamp, lerp, mapRange, sceneProgress, staggerProgress, seededRandom, ease.
- Never use Date.now, performance.now, Math.random, requestAnimationFrame, timers, fetch, storage, network APIs, workers, dynamic import, eval, Function, parent, top, or opener.
- Do not use CSS @keyframes or transitions for render-critical motion. Set styles directly in renderFrame.
- Every renderFrame call must be independent and seek safely in any order.
- Keep body copy brief and readable. Build strong static end-state HTML first, then animate entrances and purposeful transitions.
- Use the document's language, facts, and visual tone. Do not invent statistics.
- Use 1-3 scenes. Scenes on the same track may not overlap and must remain inside the total duration.
- Escape the JSON correctly. Return the complete corrected composition, never a patch or commentary.`
}

function parseCompositionResponse(
  text: string,
  required: { title: string; width: number; height: number; durationMs: number },
): VideoComposition {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  const parsed = JSON.parse(cleaned) as Record<string, unknown>
  parsed.version = 1
  parsed.width = required.width
  parsed.height = required.height
  parsed.fps = 30
  parsed.durationMs = required.durationMs
  parsed.title = typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title : required.title
  parsed.id = typeof parsed.id === 'string'
    ? parsed.id.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/^[^a-z]+/, 'video-')
    : `video-${randomUUID().slice(0, 8)}`
  return videoCompositionSchema.parse(parsed)
}

function dimensionsFor(aspectRatio: NonNullable<GenerateHtmlVideoInput['aspectRatio']>) {
  if (aspectRatio === 'portrait') return { width: 720, height: 1280 }
  if (aspectRatio === 'square') return { width: 1080, height: 1080 }
  return { width: 1280, height: 720 }
}

function stripHtml(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

async function ensureVideoBucket(admin: ReturnType<typeof createAdminClient>) {
  const { data } = await admin.storage.getBucket(VIDEO_BUCKET)
  if (data) return
  const { error } = await admin.storage.createBucket(VIDEO_BUCKET, {
    public: true,
    fileSizeLimit: 50 * 1024 * 1024,
    allowedMimeTypes: ['video/mp4', 'video/webm', 'image/gif', 'image/png'],
  })
  // A concurrent first request may win the create race. Confirm before
  // surfacing the original error.
  if (error) {
    const retry = await admin.storage.getBucket(VIDEO_BUCKET)
    if (!retry.data) throw new Error(`Could not create video storage bucket: ${error.message}`)
  }
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

import { NextRequest, NextResponse } from 'next/server'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { generateAndInsertHtmlVideoForUser } from '@/lib/actions/html-video'
import type { GenerateHtmlVideoInput } from '@/lib/actions/html-video'

export const runtime = 'nodejs'
export const maxDuration = 300

type VideoRequest = {
  prompt?: unknown
  title?: unknown
  after_region_key?: unknown
  aspect_ratio?: unknown
  duration_seconds?: unknown
  quality?: unknown
}

/**
 * Author deterministic HTML motion, render it to MP4, upload it, and insert
 * an atomic video block. Model/render cost means a doc token is insufficient:
 * the caller must use an account credential and own the document.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardDocRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { ctx } = guard
  if (!ctx.userId) {
    return jsonError(401, 'Video generation requires an account API key or device session.')
  }
  if (ctx.document.owner_id !== ctx.userId) {
    return jsonError(403, 'Only the document owner can generate videos.')
  }

  let body: VideoRequest
  try {
    body = await req.json() as VideoRequest
  } catch {
    return jsonError(400, 'Request body must be valid JSON.')
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return jsonError(400, 'prompt is required.')

  const aspectRatio = body.aspect_ratio ?? 'landscape'
  if (!['landscape', 'portrait', 'square'].includes(String(aspectRatio))) {
    return jsonError(400, 'aspect_ratio must be landscape, portrait, or square.')
  }
  const quality = body.quality ?? 'standard'
  if (!['draft', 'standard', 'high'].includes(String(quality))) {
    return jsonError(400, 'quality must be draft, standard, or high.')
  }

  const input: GenerateHtmlVideoInput = {
    documentId: id,
    prompt,
    title: typeof body.title === 'string' ? body.title : undefined,
    afterRegionKey: typeof body.after_region_key === 'string' ? body.after_region_key : undefined,
    aspectRatio: aspectRatio as GenerateHtmlVideoInput['aspectRatio'],
    durationSeconds: typeof body.duration_seconds === 'number' ? body.duration_seconds : undefined,
    quality: quality as GenerateHtmlVideoInput['quality'],
  }

  try {
    const result = await generateAndInsertHtmlVideoForUser(input, ctx.userId)
    return NextResponse.json({
      composition_id: result.compositionId,
      render_id: result.renderId,
      title: result.title,
      video_url: result.videoUrl,
      poster_url: result.posterUrl,
      inserted_region_key: result.insertion.mediaRegionKey,
      validation: result.validationReport,
    }, { status: 201 })
  } catch (error) {
    console.error('[v1/docs/:id/videos] generation failed:', error)
    const message = error instanceof Error ? error.message : 'Video generation failed.'
    return jsonError(502, message)
  }
}

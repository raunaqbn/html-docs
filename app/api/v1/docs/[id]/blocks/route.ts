import { NextRequest, NextResponse } from 'next/server'
import {
  BLOCK_TYPES,
  type BlockTypeId,
} from '@html-docs/editor/blocks/block-types'
import {
  applyBlockMutationAdmin,
  listDocumentBlocksAdmin,
} from '@/lib/block-api-ops'
import { createVersionAdmin } from '@/lib/versions-api-ops'
import { apiActor } from '../../../_auth'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { isRegionKey, readBlockJson } from './_shared'

const BLOCK_TYPE_IDS = new Set(BLOCK_TYPES.map((block) => block.id))

/**
 * Agent-facing ordered block collection.
 *
 * GET  /api/v1/docs/:id/blocks
 * POST /api/v1/docs/:id/blocks
 *
 * POST body:
 * {
 *   "after_region_key": "region-...",
 *   "type": "html",
 *   "content": "<svg>...</svg>",
 *   "media_url": "https://..." // image/video/embed only
 * }
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error

    const result = await listDocumentBlocksAdmin(guard.ctx.admin, id)
    if (!result) return jsonError(404, 'Document not found.')
    return NextResponse.json(result)
  } catch (error) {
    console.error('[v1/docs/:id/blocks] list failed:', error)
    return jsonError(500, 'Failed to list document blocks.')
  }
}
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error

    const parsed = await readBlockJson(req)
    if (!parsed.ok) return jsonError(parsed.status, parsed.error)
    const body = parsed.body

    if (!isRegionKey(body.after_region_key)) {
      return jsonError(400, '"after_region_key" must be a valid region key.')
    }
    if (
      typeof body.type !== 'string' ||
      !BLOCK_TYPE_IDS.has(body.type as BlockTypeId)
    ) {
      return jsonError(
        400,
        `"type" must be one of: ${Array.from(BLOCK_TYPE_IDS).join(', ')}.`,
      )
    }
    if (body.content !== undefined && typeof body.content !== 'string') {
      return jsonError(400, '"content" must be a string when provided.')
    }
    if (body.media_url !== undefined && typeof body.media_url !== 'string') {
      return jsonError(400, '"media_url" must be a string when provided.')
    }
    if (body.type === 'html' && !(body.content as string | undefined)?.trim()) {
      return jsonError(400, 'HTML blocks require non-empty "content".')
    }

    await createVersionAdmin(guard.ctx.admin, id, {
      author: apiActor(guard.ctx),
    })

    const result = await applyBlockMutationAdmin(guard.ctx.admin, id, {
      kind: 'insertBlockAfter',
      afterRegionKey: body.after_region_key,
      blockTypeId: body.type as BlockTypeId,
      blockContent: body.content as string | undefined,
      mediaUrl: body.media_url as string | undefined,
    })
    if (!result.ok) return jsonError(400, result.error)

    const insertedRegionKey =
      result.mediaRegionKey ?? result.newRegionKey
    const current = await listDocumentBlocksAdmin(guard.ctx.admin, id)
    const block = current?.blocks.find(
      (candidate) => candidate.region_key === insertedRegionKey,
    )

    return NextResponse.json(
      {
        block: block ?? null,
        inserted_region_key: insertedRegionKey,
        focus_region_key: result.newRegionKey,
        updated_at: current?.updated_at ?? null,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs/:id/blocks] insert failed:', error)
    return jsonError(
      500,
      error instanceof Error ? error.message : 'Failed to insert block.',
    )
  }
}

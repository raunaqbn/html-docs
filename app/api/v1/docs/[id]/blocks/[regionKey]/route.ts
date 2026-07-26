import { NextRequest, NextResponse } from 'next/server'
import {
  BLOCK_TYPES,
  type BlockTypeId,
} from '@html-docs/editor/blocks/block-types'
import {
  applyBlockMutationAdmin,
  listDocumentBlocksAdmin,
  updateBlockContentAdmin,
} from '@/lib/block-api-ops'
import { createVersionAdmin } from '@/lib/versions-api-ops'
import { apiActor } from '../../../../_auth'
import { guardDocRequest, jsonError } from '../../../../_helpers'
import { isRegionKey, readBlockJson } from '../_shared'

const BLOCK_TYPE_IDS = new Set(BLOCK_TYPES.map((block) => block.id))

async function currentBlock(
  admin: Parameters<typeof listDocumentBlocksAdmin>[0],
  documentId: string,
  regionKey: string,
) {
  const result = await listDocumentBlocksAdmin(admin, documentId)
  return {
    result,
    block: result?.blocks.find((candidate) => candidate.region_key === regionKey),
  }
}

function mutationStatus(error: string): number {
  return /not found/i.test(error) ? 404 : 400
}

/** Read one ordered block record. */
export async function GET(
  req: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; regionKey: string }> },
) {
  try {
    const { id, regionKey } = await params
    if (!isRegionKey(regionKey)) return jsonError(400, 'Invalid region key.')
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error

    const { result, block } = await currentBlock(
      guard.ctx.admin,
      id,
      regionKey,
    )
    if (!result) return jsonError(404, 'Document not found.')
    if (!block) return jsonError(404, `No block "${regionKey}" on this document.`)
    return NextResponse.json({ block, updated_at: result.updated_at })
  } catch (error) {
    console.error('[v1/docs/:id/blocks/:regionKey] read failed:', error)
    return jsonError(500, 'Failed to read block.')
  }
}

/**
 * Edit, convert, or move one block.
 *
 * Content edit:  { "content": "..." }
 * Convert:       { "type": "h2", "content": "Optional replacement" }
 * Relative move: { "move": "up" | "down" }
 * Exact move:    { "target_region_key": "region-...", "position": "before" | "after" }
 */
export async function PATCH(
  req: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; regionKey: string }> },
) {
  try {
    const { id, regionKey } = await params
    if (!isRegionKey(regionKey)) return jsonError(400, 'Invalid region key.')
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error

    const parsed = await readBlockJson(req)
    if (!parsed.ok) return jsonError(parsed.status, parsed.error)
    const body = parsed.body
    const { block: before } = await currentBlock(guard.ctx.admin, id, regionKey)
    if (!before) return jsonError(404, `No block "${regionKey}" on this document.`)

    const hasType = body.type !== undefined
    const hasMove = body.move !== undefined
    const hasTarget = body.target_region_key !== undefined || body.position !== undefined
    const operationCount = Number(hasType) + Number(hasMove) + Number(hasTarget)
    if (operationCount > 1) {
      return jsonError(400, 'Send one operation per request: content, type, move, or target position.')
    }
    if (body.content !== undefined && typeof body.content !== 'string') {
      return jsonError(400, '"content" must be a string when provided.')
    }
    if (body.media_url !== undefined && typeof body.media_url !== 'string') {
      return jsonError(400, '"media_url" must be a string when provided.')
    }

    let focusRegionKey: string | undefined = regionKey

    if (hasType) {
      if (
        typeof body.type !== 'string' ||
        !BLOCK_TYPE_IDS.has(body.type as BlockTypeId)
      ) {
        return jsonError(
          400,
          `"type" must be one of: ${Array.from(BLOCK_TYPE_IDS).join(', ')}.`,
        )
      }
      if (body.type === 'html' && !(body.content as string | undefined)?.trim()) {
        return jsonError(400, 'Converting to HTML requires non-empty "content".')
      }

      await createVersionAdmin(guard.ctx.admin, id, {
        author: apiActor(guard.ctx),
      })
      const result = await applyBlockMutationAdmin(guard.ctx.admin, id, {
        kind: 'convertType',
        regionKey,
        blockTypeId: body.type as BlockTypeId,
        sourceContent: before.content,
        blockContent: body.content as string | undefined,
        mediaUrl: body.media_url as string | undefined,
      })
      if (!result.ok) return jsonError(mutationStatus(result.error), result.error)
      focusRegionKey = result.newRegionKey

      // convertType normally preserves the existing row. When an API caller
      // explicitly supplies replacement content for a text-like target,
      // persist that replacement as part of the same logical request.
      const targetType = BLOCK_TYPES.find((block) => block.id === body.type)
      if (
        typeof body.content === 'string' &&
        body.type !== 'html' &&
        !targetType?.insertOnly
      ) {
        const contentResult = await updateBlockContentAdmin(
          guard.ctx.admin,
          id,
          regionKey,
          body.content,
        )
        if (!contentResult.ok) {
          return jsonError(mutationStatus(contentResult.error), contentResult.error)
        }
      }
    } else if (hasMove) {
      if (body.move !== 'up' && body.move !== 'down') {
        return jsonError(400, '"move" must be "up" or "down".')
      }
      await createVersionAdmin(guard.ctx.admin, id, {
        author: apiActor(guard.ctx),
      })
      const result = await applyBlockMutationAdmin(guard.ctx.admin, id, {
        kind: 'move',
        regionKey,
        direction: body.move,
      })
      if (!result.ok) return jsonError(mutationStatus(result.error), result.error)
    } else if (hasTarget) {
      if (!isRegionKey(body.target_region_key)) {
        return jsonError(400, '"target_region_key" must be a valid region key.')
      }
      if (body.position !== 'before' && body.position !== 'after') {
        return jsonError(400, '"position" must be "before" or "after".')
      }
      await createVersionAdmin(guard.ctx.admin, id, {
        author: apiActor(guard.ctx),
      })
      const result = await applyBlockMutationAdmin(guard.ctx.admin, id, {
        kind: 'moveToSibling',
        regionKey,
        targetRegionKey: body.target_region_key,
        position: body.position,
      })
      if (!result.ok) return jsonError(mutationStatus(result.error), result.error)
    } else if (typeof body.content === 'string') {
      await createVersionAdmin(guard.ctx.admin, id, {
        author: apiActor(guard.ctx),
      })
      const result = await updateBlockContentAdmin(
        guard.ctx.admin,
        id,
        regionKey,
        body.content,
      )
      if (!result.ok) return jsonError(mutationStatus(result.error), result.error)
    } else {
      return jsonError(400, 'Provide "content", "type", "move", or a target position.')
    }

    const current = await listDocumentBlocksAdmin(guard.ctx.admin, id)
    const block = current?.blocks.find(
      (candidate) => candidate.region_key === regionKey,
    )
    return NextResponse.json({
      block: block ?? null,
      focus_region_key: focusRegionKey,
      updated_at: current?.updated_at ?? null,
    })
  } catch (error) {
    console.error('[v1/docs/:id/blocks/:regionKey] update failed:', error)
    return jsonError(
      500,
      error instanceof Error ? error.message : 'Failed to update block.',
    )
  }
}

export async function DELETE(
  req: NextRequest,
  {
    params,
  }: { params: Promise<{ id: string; regionKey: string }> },
) {
  try {
    const { id, regionKey } = await params
    if (!isRegionKey(regionKey)) return jsonError(400, 'Invalid region key.')
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error

    const { block } = await currentBlock(guard.ctx.admin, id, regionKey)
    if (!block) return jsonError(404, `No block "${regionKey}" on this document.`)

    await createVersionAdmin(guard.ctx.admin, id, {
      author: apiActor(guard.ctx),
    })
    const result = await applyBlockMutationAdmin(guard.ctx.admin, id, {
      kind: 'delete',
      regionKey,
    })
    if (!result.ok) return jsonError(mutationStatus(result.error), result.error)

    return NextResponse.json({
      deleted: true,
      region_key: regionKey,
    })
  } catch (error) {
    console.error('[v1/docs/:id/blocks/:regionKey] delete failed:', error)
    return jsonError(
      500,
      error instanceof Error ? error.message : 'Failed to delete block.',
    )
  }
}

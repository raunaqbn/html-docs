import { timedRead } from '../../../_read'
import { NextRequest, NextResponse } from 'next/server'
import {
  listCommentsAdmin,
  createCommentAdmin,
  type CreateCommentInput,
} from '@/lib/comments-api-ops'
import { guardDocRequest, jsonError } from '../../../_helpers'
import { apiActor } from '../../../_auth'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import type { StructuredDocumentProjection } from '@html-docs/editor/structured/types'
import { revalidateDocumentViews } from '@/lib/document-cache'

/**
 * Comments on a document.
 *
 * `GET  /api/v1/docs/:id/comments` — list comment threads (root comments
 *   with nested `replies`). Query params:
 *     resolved=true|false|all   (default all)
 *     region_key=<key>          (restrict to one region)
 * `POST /api/v1/docs/:id/comments` — create a comment. Body:
 *     {
 *       content: string,            // required
 *       region_key?: string|null,   // anchor to a region
 *       parent_id?: string|null,    // reply to a thread
 *       selected_text?: string|null,// anchor to a text span
 *       anchor_offset?: number|null,// text offset, or media time in milliseconds
 *       structured_node_id?: string|null,
 *       from?: number|null,          // node-relative structured offset
 *       to?: number|null
 *     }
 *
 * A comment created via the API is always attributed to the calling
 * agent (`author_type: 'agent'`) and rendered distinctly in the editor.
 */

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  return timedRead(req, async (signal, mark) => {
    try {
      const { id } = await params
      const guard = await guardDocRequest(req, id, 'read', { signal })
      mark('auth_doc')
      if ('error' in guard) return guard.error
      const { admin } = guard.ctx

      const resolvedParam = req.nextUrl.searchParams.get('resolved')
      const resolved =
        resolvedParam === 'true' || resolvedParam === 'false'
          ? (resolvedParam as 'true' | 'false')
          : 'all'
      const regionKey = req.nextUrl.searchParams.get('region_key') || undefined

      const comments = await listCommentsAdmin(admin, id, { resolved, regionKey })
      mark('comments')
      return NextResponse.json({ comments })
    } catch (error) {
      console.error('[v1/docs/:id/comments] list failed:', error)
      return jsonError(500, 'Failed to list comments.')
    }
  })
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    let body: Record<string, unknown>
    try {
      body = (await req.json()) as Record<string, unknown>
    } catch {
      return jsonError(400, 'Invalid JSON body.')
    }

    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!content) return jsonError(400, 'A non-empty "content" field is required.')

    const regionKey = typeof body.region_key === 'string' ? body.region_key : null
    const structuredNodeId =
      typeof body.structured_node_id === 'string'
        ? body.structured_node_id
        : null
    const parentId = typeof body.parent_id === 'string' ? body.parent_id : null
    const { document } = guard.ctx

    // A region anchor must name a region that exists on this doc.
    const isNativePdfAnchor =
      document.type === 'pdf' && /^page-[1-9]\d*$/.test(regionKey || '')
    const isNativeMediaAnchor =
      (document.type === 'audio' || document.type === 'video') &&
      /^time-\d+$/.test(regionKey || '') &&
      typeof body.anchor_offset === 'number' &&
      body.anchor_offset >= 0
    if (
      regionKey &&
      document.editor_engine !== 'structured' &&
      !isNativePdfAnchor &&
      !isNativeMediaAnchor
    ) {
      const { data: region } = await admin
        .from('editable_regions')
        .select('region_key')
        .eq('document_id', id)
        .eq('region_key', regionKey)
        .maybeSingle()
      if (!region) return jsonError(404, `No region "${regionKey}" on this document.`)
    }
    if (document.editor_engine === 'structured') {
      const nodeId = structuredNodeId || regionKey
      if (!nodeId) {
        return jsonError(
          400,
          'Structured comments require "structured_node_id" (or "region_key" as a compatibility alias).',
        )
      }
      const projection = await refreshStructuredProjection(id, {
        admin,
        requireCurrent: true,
      })
      if (!projection) {
        return jsonError(503, 'Structured document state is unavailable.')
      }
      const hasNode = (
        node: StructuredDocumentProjection['content'],
      ): boolean =>
        node.attrs?.id === nodeId ||
        (node.content || []).some((child) => hasNode(child))
      if (!hasNode(projection.content)) {
        return jsonError(404, `No structured node "${nodeId}" on this document.`)
      }
    }

    // A reply's parent must be a comment on this same doc.
    if (parentId) {
      const { data: parent } = await admin
        .from('document_comments')
        .select('id, document_id')
        .eq('id', parentId)
        .maybeSingle()
      if (!parent || parent.document_id !== id) {
        return jsonError(400, 'parent_id must reference a comment on this document.')
      }
    }

    const input: CreateCommentInput = {
      content,
      regionKey,
      parentId,
      selectedText: typeof body.selected_text === 'string' ? body.selected_text : null,
      anchorOffset:
        typeof body.anchor_offset === 'number' ? body.anchor_offset : null,
      structuredNodeId:
        document.editor_engine === 'structured'
          ? structuredNodeId || regionKey
          : null,
      structuredRange:
        Number.isInteger(body.from) &&
        Number.isInteger(body.to) &&
        Number(body.from) >= 0 &&
        Number(body.to) > Number(body.from)
          ? { from: Number(body.from), to: Number(body.to) }
          : null,
    }

    const comment = await createCommentAdmin(admin, id, input, apiActor(guard.ctx))
    if (!comment) return jsonError(500, 'Failed to create comment.')

    // Surface the new comment to human viewers of either doc route.
    await revalidateDocumentViews(id)

    return NextResponse.json({ comment }, { status: 201 })
  } catch (error) {
    console.error('[v1/docs/:id/comments] create failed:', error)
    return jsonError(500, 'Failed to create comment.')
  }
}

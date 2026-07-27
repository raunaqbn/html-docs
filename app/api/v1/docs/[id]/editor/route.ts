import { NextRequest, NextResponse } from 'next/server'
import { listDocumentBlocksAdmin } from '@/lib/block-api-ops'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import { hashStructuredText } from '@html-docs/editor/structured/commands'
import type { JSONContent } from '@tiptap/core'
import { guardDocRequest, jsonError } from '../../../_helpers'

function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  return (node.content || []).map(textOf).join('')
}

async function structuredChecks(content: JSONContent) {
  const nodes: Array<{
    nodeId: string
    type: string
    text: string
    expectedTextHash: string
    expectedAttributes: Record<string, unknown>
  }> = []
  const visit = async (node: JSONContent) => {
    const id = typeof node.attrs?.id === 'string' ? node.attrs.id : null
    if (id) {
      const text = textOf(node)
      nodes.push({
        nodeId: id,
        type: node.type || 'unknown',
        text,
        expectedTextHash: await hashStructuredText(text),
        expectedAttributes: { ...(node.attrs || {}) },
      })
    }
    for (const child of node.content || []) await visit(child)
  }
  await visit(content)
  return nodes
}

/**
 * Read the live semantic editor state for either document engine.
 *
 * Region documents return ordered blocks with stable region keys and visible
 * text offsets. Structured documents return Tiptap JSON, theme, and target
 * checks that can be round-tripped to POST /editor/commands.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin, document } = guard.ctx

    if (document.editor_engine === 'structured') {
      const projection = await refreshStructuredProjection(id, {
        admin,
        requireCurrent: true,
      })
      if (!projection) {
        return jsonError(503, 'Structured document state is unavailable.')
      }
      return NextResponse.json({
        id,
        title: document.title,
        editor_engine: 'structured',
        schema_version: projection.schema_version,
        content: projection.content,
        theme: projection.theme,
        plain_text: projection.plain_text,
        node_checks: await structuredChecks(projection.content),
        updated_at: projection.updated_at || projection.projected_at,
      })
    }

    const state = await listDocumentBlocksAdmin(admin, id)
    if (!state) return jsonError(404, 'Document not found.')
    return NextResponse.json({
      id,
      title: document.title,
      editor_engine: 'regions',
      blocks: state.blocks,
      offset_unit: 'visible UTF-16 characters inside block.content',
      updated_at: state.updated_at,
    })
  } catch (error) {
    console.error('[v1/docs/:id/editor] read failed:', error)
    return jsonError(
      500,
      error instanceof Error ? error.message : 'Failed to read editor state.',
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { apiActor } from '../../../../_auth'
import { guardDocRequest, jsonError } from '../../../../_helpers'
import {
  applyStructuredCommands,
} from '@html-docs/editor/structured/commands'
import {
  refreshStructuredProjection,
  restoreStructuredContent,
  StructuredContentConflictError,
} from '@/lib/structured-documents'
import { createVersionAdmin } from '@/lib/versions-api-ops'
import {
  renderDocsmithVisual,
  DOCSMITH_VISUAL_KINDS,
} from '@/lib/docsmith-visuals'
import { insertRegionVisualAdmin } from '@/lib/docsmith-visual-ops'

const visualSpecSchema = z.object({
  kind: z.enum(DOCSMITH_VISUAL_KINDS),
  title: z.string().min(1).max(200),
  eyebrow: z.string().max(120).optional(),
  summary: z.string().max(1_200).optional(),
  tone: z
    .enum(['ink', 'ocean', 'forest', 'amber', 'plum', 'rose'])
    .optional(),
  items: z
    .array(
      z.object({
        label: z.string().max(200).optional(),
        title: z.string().max(300).optional(),
        value: z.string().max(200).optional(),
        detail: z.string().max(1_200).optional(),
        status: z.string().max(120).optional(),
        left: z.string().max(600).optional(),
        right: z.string().max(600).optional(),
      }),
    )
    .max(12)
    .optional(),
  columns: z.array(z.string().max(200)).max(6).optional(),
  rows: z
    .array(
      z.object({
        label: z.string().max(200),
        values: z.array(z.string().max(1_200)).max(6),
      }),
    )
    .max(16)
    .optional(),
  note: z.string().max(1_200).optional(),
})

const bodySchema = z.object({
  anchor_id: z.string().min(1),
  spec: visualSpecSchema,
})

/**
 * Insert one design-system visual through either editor engine.
 *
 * The API accepts meaning, not markup. The server renders the bounded visual,
 * creates a recovery version, and commits through the active collaboration
 * engine so API agents and Docsmith produce identical output.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error

    const parsed = bodySchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) {
      return jsonError(
        400,
        parsed.error.issues[0]?.message || 'Invalid visual specification.',
      )
    }
    let source: string
    try {
      source = renderDocsmithVisual(parsed.data.spec)
    } catch (error) {
      return jsonError(
        400,
        error instanceof Error ? error.message : 'Invalid visual.',
      )
    }

    if (guard.ctx.document.editor_engine === 'structured') {
      const projection = await refreshStructuredProjection(id, {
        admin: guard.ctx.admin,
        requireCurrent: true,
      })
      if (!projection) {
        return jsonError(503, 'Structured document state is unavailable.')
      }
      const command = {
        type: 'insert_nodes' as const,
        anchorNodeId: parsed.data.anchor_id,
        position: 'after' as const,
        nodes: [
          {
            type: 'htmlBlock',
            attrs: {
              id: crypto.randomUUID(),
              source,
              mode: 'preview',
            },
          },
        ],
      }
      const preview = await applyStructuredCommands(
        projection.content,
        projection.theme,
        [command],
      )
      if (preview.conflicts.length) {
        return NextResponse.json(
          { error: 'Visual insertion conflicted.', conflicts: preview.conflicts },
          { status: 409 },
        )
      }
      const recovery = await createVersionAdmin(guard.ctx.admin, id, {
        name: 'Recovery point before agent visual insertion',
        author: apiActor(guard.ctx),
        forceNew: true,
      })
      if (!recovery) {
        return jsonError(
          503,
          'Could not create a recovery point, so no visual was inserted.',
        )
      }
      try {
        const committed = await restoreStructuredContent({
          documentId: id,
          content: preview.content,
          theme: preview.theme,
          title: guard.ctx.document.title || 'Untitled',
          admin: guard.ctx.admin,
          expectedContent: projection.content,
        })
        return NextResponse.json(
          {
            ok: true,
            editor_engine: 'structured',
            content: committed.content,
            theme: committed.theme,
            recovery_version_id: recovery.id,
          },
          { status: 201 },
        )
      } catch (error) {
        if (error instanceof StructuredContentConflictError) {
          return jsonError(
            409,
            'The document changed before the visual was inserted.',
          )
        }
        throw error
      }
    }

    const recovery = await createVersionAdmin(guard.ctx.admin, id, {
      name: 'Recovery point before agent visual insertion',
      author: apiActor(guard.ctx),
      forceNew: true,
    })
    if (!recovery) {
      return jsonError(
        503,
        'Could not create a recovery point, so no visual was inserted.',
      )
    }
    const result = await insertRegionVisualAdmin({
      admin: guard.ctx.admin,
      documentId: id,
      anchorRegionKey: parsed.data.anchor_id,
      spec: parsed.data.spec,
    })
    if (!result.ok) return jsonError(409, result.error)
    return NextResponse.json(
      {
        ok: true,
        editor_engine: 'regions',
        inserted_region_key: result.regionKey,
        focus_region_key: result.regionKey,
        recovery_version_id: recovery.id,
      },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs/:id/editor/visuals] insertion failed:', error)
    return jsonError(
      500,
      error instanceof Error ? error.message : 'Failed to insert visual.',
    )
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { apiActor } from '../../../../_auth'
import { guardDocRequest, jsonError } from '../../../../_helpers'
import { applyRegionCommandsAdmin } from '@/lib/region-command-ops'
import {
  applyStructuredCommands,
} from '@html-docs/editor/structured/commands'
import type {
  StructuredCommand,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import type { RegionCommand } from '@html-docs/editor/regions/types'
import {
  refreshStructuredProjection,
  restoreStructuredContent,
  StructuredContentConflictError,
} from '@/lib/structured-documents'
import { createVersionAdmin } from '@/lib/versions-api-ops'

const structuredInlineMark = z.object({
  type: z.enum([
    'bold',
    'italic',
    'underline',
    'strike',
    'code',
    'link',
    'highlight',
    'textStyle',
  ]),
  attrs: z
    .object({
      href: z.string().optional(),
      target: z.literal('_blank').nullable().optional(),
      color: z.string().optional(),
      backgroundColor: z.string().optional(),
      fontFamily: z.string().optional(),
      fontSize: z.string().optional(),
      lineHeight: z.string().optional(),
    })
    .strict()
    .optional(),
})

const structuredCommand = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('replace_text'),
    nodeId: z.string(),
    text: z.string(),
    from: z.number().int().nonnegative().optional(),
    to: z.number().int().nonnegative().optional(),
  }),
  z.object({
    type: z.literal('insert_nodes'),
    anchorNodeId: z.string(),
    position: z.enum(['before', 'after', 'inside_start', 'inside_end']),
    nodes: z.array(z.record(z.string(), z.unknown())).min(1),
  }),
  z.object({ type: z.literal('delete_nodes'), nodeIds: z.array(z.string()).min(1) }),
  z.object({
    type: z.literal('move_node'),
    nodeId: z.string(),
    anchorNodeId: z.string(),
    position: z.enum(['before', 'after']),
  }),
  z.object({
    type: z.literal('set_node_type'),
    nodeId: z.string(),
    nodeType: z.string(),
    attributes: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    type: z.literal('set_marks'),
    nodeId: z.string(),
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    add: z.array(structuredInlineMark).optional(),
    remove: z
      .array(
        z.enum([
          'bold',
          'italic',
          'underline',
          'strike',
          'code',
          'link',
          'highlight',
          'textStyle',
        ]),
      )
      .optional(),
  }),
  z.object({
    type: z.literal('set_node_attributes'),
    nodeId: z.string(),
    attributes: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal('set_document_theme'),
    theme: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal('replace_document'),
    content: z.record(z.string(), z.unknown()),
    theme: z.record(z.string(), z.unknown()).optional(),
  }),
])

const regionMark = z.object({
  type: z.enum([
    'bold',
    'italic',
    'underline',
    'strike',
    'code',
    'link',
    'highlight',
    'textStyle',
  ]),
  attrs: z
    .object({
      href: z.string().optional(),
      color: z.string().optional(),
      backgroundColor: z.string().optional(),
      fontFamily: z.string().optional(),
      fontSize: z.string().optional(),
    })
    .strict()
    .optional(),
})

const regionBlockStyle = z
  .object({
    textAlign: z
      .enum(['left', 'center', 'right', 'justify'])
      .nullable()
      .optional(),
    indentPx: z.number().int().min(0).max(400).nullable().optional(),
    lineHeight: z.enum(['1', '1.15', '1.5', '2']).nullable().optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable()
      .optional(),
    backgroundColor: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (style) => Object.values(style).some((value) => value !== undefined),
    { message: 'A block style command requires at least one property.' },
  )

const regionCommand = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('set_marks'),
    regionKey: z.string(),
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    expectedText: z.string().optional(),
    add: z.array(regionMark).optional(),
    remove: z
      .array(
        z.enum([
          'bold',
          'italic',
          'underline',
          'strike',
          'code',
          'link',
          'highlight',
          'textStyle',
        ]),
      )
      .optional(),
  }),
  z.object({
    type: z.literal('replace_text'),
    regionKey: z.string(),
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
    text: z.string(),
    expectedText: z.string().optional(),
  }),
  z.object({
    type: z.literal('set_block_type'),
    regionKey: z.string(),
    blockType: z.enum([
      'text',
      'h1',
      'h2',
      'h3',
      'bullet',
      'numbered',
      'quote',
      'callout',
      'todo',
      'code',
    ]),
  }),
  z.object({
    type: z.literal('set_block_style'),
    regionKey: z.string(),
    style: regionBlockStyle,
  }),
])

const bodySchema = z.object({
  commands: z.array(z.unknown()).min(1).max(50),
  target_checks: z
    .array(
      z.object({
        nodeId: z.string(),
        expectedTextHash: z.string().optional(),
        expectedAttributes: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .optional(),
})

/** Apply one recoverable, realtime command batch through the active editor engine. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error

    let raw: unknown
    try {
      raw = await req.json()
    } catch {
      return jsonError(400, 'Invalid JSON body.')
    }
    const parsedBody = bodySchema.safeParse(raw)
    if (!parsedBody.success) {
      return jsonError(400, parsedBody.error.issues[0]?.message || 'Invalid command batch.')
    }

    if (guard.ctx.document.editor_engine === 'structured') {
      const parsedCommands = z
        .array(structuredCommand)
        .safeParse(parsedBody.data.commands)
      if (!parsedCommands.success) {
        return jsonError(
          400,
          parsedCommands.error.issues[0]?.message ||
            'Invalid structured command.',
        )
      }
      const projection = await refreshStructuredProjection(id, {
        admin: guard.ctx.admin,
        requireCurrent: true,
      })
      if (!projection) {
        return jsonError(503, 'Structured document state is unavailable.')
      }
      const commands = parsedCommands.data as StructuredCommand[]
      const checks =
        (parsedBody.data.target_checks || []) as StructuredTargetCheck[]
      const result = await applyStructuredCommands(
        projection.content,
        projection.theme,
        commands,
        checks,
      )
      if (result.conflicts.length) {
        return NextResponse.json(
          { error: 'Command batch conflicted.', conflicts: result.conflicts },
          { status: 409 },
        )
      }
      const recovery = await createVersionAdmin(guard.ctx.admin, id, {
        name: 'Recovery point before agent editor commands',
        author: apiActor(guard.ctx),
        forceNew: true,
      })
      if (!recovery) {
        return jsonError(
          503,
          'Could not create a recovery point, so no commands were applied.',
        )
      }
      let committed
      try {
        committed = await restoreStructuredContent({
          documentId: id,
          content: result.content,
          theme: result.theme,
          title: guard.ctx.document.title || 'Untitled',
          admin: guard.ctx.admin,
          expectedContent: projection.content,
        })
      } catch (error) {
        if (error instanceof StructuredContentConflictError) {
          return NextResponse.json(
            { error: error.message, conflicts: [{ reason: 'changed_content' }] },
            { status: 409 },
          )
        }
        throw error
      }
      return NextResponse.json({
        ok: true,
        editor_engine: 'structured',
        applied_command_indexes: result.appliedCommandIndexes,
        content: committed.content,
        theme: committed.theme,
        updated_at: committed.updated_at || committed.projected_at,
        recovery_version_id: recovery.id,
      })
    }

    const parsedCommands = z.array(regionCommand).safeParse(parsedBody.data.commands)
    if (!parsedCommands.success) {
      return jsonError(
        400,
        parsedCommands.error.issues[0]?.message || 'Invalid region command.',
      )
    }
    const result = await applyRegionCommandsAdmin({
      admin: guard.ctx.admin,
      documentId: id,
      commands: parsedCommands.data as RegionCommand[],
      author: apiActor(guard.ctx),
      recoveryName: 'Recovery point before agent editor commands',
    })
    if (!result.ok) {
      return NextResponse.json(
        { error: 'Command batch conflicted.', conflicts: result.conflicts },
        { status: 409 },
      )
    }
    return NextResponse.json({
      ok: true,
      editor_engine: 'regions',
      applied_command_indexes: result.appliedCommandIndexes,
      changed_regions: result.changedRegions,
      focus_region_key: result.focusRegionKey,
      recovery_version_id: result.recoveryVersionId,
    })
  } catch (error) {
    console.error('[v1/docs/:id/editor/commands] apply failed:', error)
    return jsonError(
      500,
      error instanceof Error
        ? error.message
        : 'Failed to apply editor commands.',
    )
  }
}

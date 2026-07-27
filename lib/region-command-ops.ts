import type { createAdminClient } from '@/lib/supabase/admin'
import {
  applyRegionMarks,
  RegionFormattingConflictError,
  replaceRegionText,
} from '@html-docs/editor/regions/formatting'
import type {
  RegionCommand,
  RegionCommandConflict,
} from '@html-docs/editor/regions/types'
import type { BlockTypeId } from '@html-docs/editor/blocks/block-types'
import {
  applyBlockMutationAdmin,
  applyRegionBlockStyleAdmin,
  listDocumentBlocksAdmin,
} from '@/lib/block-api-ops'
import {
  RegionBlockStyleError,
  regionBlockStylePatch,
} from '@html-docs/editor/regions/block-style'
import { updateRegionContentAdmin } from '@/lib/document-api-ops'
import { createVersionAdmin, type ApiVersionAuthor } from '@/lib/versions-api-ops'

type AdminClient = ReturnType<typeof createAdminClient>

export type RegionCommandResult =
  | {
      ok: true
      appliedCommandIndexes: number[]
      changedRegions: Array<{ regionKey: string; content: string }>
      focusRegionKey: string | null
      recoveryVersionId: string
    }
  | {
      ok: false
      conflicts: RegionCommandConflict[]
      appliedCommandIndexes: number[]
      changedRegions: Array<{ regionKey: string; content: string }>
    }

type PlannedRegion = {
  original: string
  content: string
  commandIndexes: number[]
}

export async function applyRegionCommandsAdmin(options: {
  admin: AdminClient
  documentId: string
  commands: RegionCommand[]
  author: ApiVersionAuthor
  recoveryName?: string
}): Promise<RegionCommandResult> {
  if (!options.commands.length || options.commands.length > 50) {
    return {
      ok: false,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'invalid',
          message: 'Send between 1 and 50 region commands.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const { data: document, error: documentError } = await options.admin
    .from('documents')
    .select('editor_engine')
    .eq('id', options.documentId)
    .maybeSingle()
  if (documentError) throw documentError
  if (!document || document.editor_engine === 'structured') {
    return {
      ok: false,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'invalid',
          message: 'This document does not use the region editor.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const blockState = await listDocumentBlocksAdmin(
    options.admin,
    options.documentId,
  )
  if (!blockState) {
    return {
      ok: false,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'missing_target',
          message: 'Document not found.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const blocks = new Map(
    blockState.blocks.map((block) => [block.region_key, block]),
  )
  const plans = new Map<string, PlannedRegion>()
  const conflicts: RegionCommandConflict[] = []

  for (let index = 0; index < options.commands.length; index += 1) {
    const command = options.commands[index]
    const block = blocks.get(command.regionKey)
    if (!block) {
      conflicts.push({
        commandIndex: index,
        regionKey: command.regionKey,
        reason: 'missing_target',
        message: `Block "${command.regionKey}" no longer exists.`,
      })
      continue
    }
    if (command.type === 'set_block_type') continue
    if (command.type === 'set_block_style') {
      try {
        regionBlockStylePatch(command.style)
      } catch (error) {
        conflicts.push({
          commandIndex: index,
          regionKey: command.regionKey,
          reason: 'invalid',
          message:
            error instanceof RegionBlockStyleError
              ? error.message
              : 'Invalid block style command.',
        })
      }
      continue
    }

    const plan = plans.get(command.regionKey) || {
      original: block.content,
      content: block.content,
      commandIndexes: [],
    }
    try {
      plan.content =
        command.type === 'set_marks'
          ? applyRegionMarks(plan.content, command)
          : replaceRegionText(plan.content, command)
      plan.commandIndexes.push(index)
      plans.set(command.regionKey, plan)
    } catch (error) {
      conflicts.push({
        commandIndex: index,
        regionKey: command.regionKey,
        reason:
          error instanceof RegionFormattingConflictError &&
          error.reason === 'changed_content'
            ? 'changed_content'
            : 'invalid',
        message:
          error instanceof Error ? error.message : 'Invalid region command.',
      })
    }
  }

  if (conflicts.length) {
    return {
      ok: false,
      conflicts,
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const recovery = await createVersionAdmin(
    options.admin,
    options.documentId,
    {
      name:
        options.recoveryName ||
        'Recovery point before agent formatting',
      author: options.author,
      forceNew: true,
    },
  )
  if (!recovery) {
    return {
      ok: false,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'invalid',
          message:
            'Could not create a recovery point, so no formatting was applied.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const appliedCommandIndexes: number[] = []
  const changedRegions: Array<{ regionKey: string; content: string }> = []
  for (const [regionKey, plan] of plans) {
    if (plan.content === plan.original) {
      appliedCommandIndexes.push(...plan.commandIndexes)
      continue
    }
    const updated = await updateRegionContentAdmin(
      options.admin,
      options.documentId,
      regionKey,
      plan.content,
      { expectedContent: plan.original },
    )
    if (!updated.ok) {
      return {
        ok: false,
        conflicts: [
          {
            commandIndex: plan.commandIndexes[0] ?? -1,
            regionKey,
            reason:
              updated.reason === 'not_found'
                ? 'missing_target'
                : 'changed_content',
            message:
              updated.reason === 'not_found'
                ? `Block "${regionKey}" no longer exists.`
                : `Block "${regionKey}" changed while the agent was formatting it.`,
          },
        ],
        appliedCommandIndexes,
        changedRegions,
      }
    }
    appliedCommandIndexes.push(...plan.commandIndexes)
    changedRegions.push({ regionKey, content: plan.content })
  }

  let focusRegionKey: string | null = null
  for (let index = 0; index < options.commands.length; index += 1) {
    const command = options.commands[index]
    if (command.type === 'set_block_style') {
      const mutation = await applyRegionBlockStyleAdmin(
        options.admin,
        options.documentId,
        command,
      )
      if (!mutation.ok) {
        return {
          ok: false,
          conflicts: [
            {
              commandIndex: index,
              regionKey: command.regionKey,
              reason: 'invalid',
              message: mutation.error,
            },
          ],
          appliedCommandIndexes,
          changedRegions,
        }
      }
      appliedCommandIndexes.push(index)
      focusRegionKey = command.regionKey
      continue
    }
    if (command.type !== 'set_block_type') continue
    const block = blocks.get(command.regionKey)!
    const plannedContent = plans.get(command.regionKey)?.content ?? block.content
    const mutation = await applyBlockMutationAdmin(
      options.admin,
      options.documentId,
      {
        kind: 'convertType',
        regionKey: command.regionKey,
        blockTypeId: command.blockType as BlockTypeId,
        sourceContent: plannedContent,
      },
    )
    if (!mutation.ok) {
      return {
        ok: false,
        conflicts: [
          {
            commandIndex: index,
            regionKey: command.regionKey,
            reason: 'invalid',
            message: mutation.error,
          },
        ],
        appliedCommandIndexes,
        changedRegions,
      }
    }
    appliedCommandIndexes.push(index)
    focusRegionKey = mutation.newRegionKey || command.regionKey
  }

  appliedCommandIndexes.sort((a, b) => a - b)
  return {
    ok: true,
    appliedCommandIndexes,
    changedRegions,
    focusRegionKey,
    recoveryVersionId: recovery.id,
  }
}

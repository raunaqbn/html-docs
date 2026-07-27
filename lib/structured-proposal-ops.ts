import type { createAdminClient } from '@/lib/supabase/admin'
import {
  applyStructuredCommands,
  hashStructuredText,
} from '@html-docs/editor/structured/commands'
import type {
  StructuredCommand,
  StructuredDocumentProjection,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import { refreshStructuredProjection } from '@/lib/structured-documents'

type AdminClient = ReturnType<typeof createAdminClient>

function textOf(node: StructuredDocumentProjection['content']): string {
  if (node.type === 'text') return node.text || ''
  return (node.content || []).map(textOf).join('')
}

function findNode(
  node: StructuredDocumentProjection['content'],
  id: string,
): StructuredDocumentProjection['content'] | null {
  if (node.attrs?.id === id) return node
  for (const child of node.content || []) {
    const found = findNode(child, id)
    if (found) return found
  }
  return null
}

function commandTargets(command: StructuredCommand): string[] {
  switch (command.type) {
    case 'replace_text':
    case 'set_node_type':
    case 'set_marks':
    case 'set_node_attributes':
      return [command.nodeId]
    case 'insert_nodes':
      return [command.anchorNodeId]
    case 'delete_nodes':
      return command.nodeIds
    case 'move_node':
      return [command.nodeId, command.anchorNodeId]
    case 'set_document_theme':
    case 'replace_document':
      return []
  }
}

async function checksForCommands(
  projection: StructuredDocumentProjection,
  commands: StructuredCommand[],
): Promise<StructuredTargetCheck[]> {
  const ids = Array.from(new Set(commands.flatMap(commandTargets)))
  const checks: StructuredTargetCheck[] = []
  for (const nodeId of ids) {
    const node = findNode(projection.content, nodeId)
    if (!node) continue
    checks.push({
      nodeId,
      expectedTextHash: await hashStructuredText(textOf(node)),
      expectedAttributes: { ...(node.attrs || {}) },
    })
  }
  return checks
}

export async function persistStructuredProposal(options: {
  admin: AdminClient
  documentId: string
  toolCallId: string
  commands: StructuredCommand[]
  explanation: string
  model?: string | null
  promptReference?: string | null
  createdBy?: string | null
}) {
  const projection = await refreshStructuredProjection(options.documentId, {
    admin: options.admin,
    requireCurrent: true,
  })
  if (!projection) throw new Error('Structured document projection unavailable.')

  const targetChecks = await checksForCommands(projection, options.commands)
  const preview = await applyStructuredCommands(
    projection.content,
    projection.theme,
    options.commands,
    targetChecks,
  )

  // Insert once instead of upserting. A proposal can be accepted/rejected
  // while the stream's onFinish callback is still running; an upsert from
  // that callback would otherwise reset the resolved row back to pending.
  const { data, error } = await options.admin
    .from('structured_transaction_proposals')
    .insert(
      {
        document_id: options.documentId,
        tool_call_id: options.toolCallId,
        created_by: options.createdBy || null,
        model: options.model || null,
        prompt_reference: options.promptReference || null,
        explanation: options.explanation,
        target_checks: targetChecks,
        commands: options.commands,
        preview: {
          content: preview.content,
          theme: preview.theme,
          conflicts: preview.conflicts,
        },
        status: preview.conflicts.length ? 'conflicted' : 'pending',
      },
    )
    .select('*')
    .single()
  if (error?.code === '23505') {
    const { data: existing, error: existingError } = await options.admin
      .from('structured_transaction_proposals')
      .select('*')
      .eq('document_id', options.documentId)
      .eq('tool_call_id', options.toolCallId)
      .single()
    if (existingError) throw existingError
    return existing
  }
  if (error) throw error
  return data
}

'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import type {
  StructuredCommand,
  StructuredDocumentTheme,
  StructuredTargetCheck,
  TransactionProposalStatus,
} from '@html-docs/editor/structured/types'
import { recordStructuredEditorEvent } from '@/lib/structured-events'
import { persistStructuredProposal } from '@/lib/structured-proposal-ops'
import { createVersionAdmin } from '@/lib/versions-api-ops'

async function getAccess(documentId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false as const, error: 'Sign in to apply AI edits.' }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })
  if (!access.exists) return { ok: false as const, error: 'Document not found.' }
  if (!access.canEdit) {
    return { ok: false as const, error: 'You do not have edit access.' }
  }
  if (access.editorEngine !== 'structured') {
    return { ok: false as const, error: 'This is not a structured document.' }
  }
  return { ok: true as const, admin, user }
}

export type PreparedStructuredProposal =
  | {
      ok: true
      proposal: {
        id: string
        commands: StructuredCommand[]
        targetChecks: StructuredTargetCheck[]
        explanation: string
      }
    }
  | { ok: false; error: string }

export async function prepareStructuredProposalAcceptance(
  documentId: string,
  toolCallId: string,
  fallback?: {
    commands: StructuredCommand[]
    explanation: string
  },
): Promise<PreparedStructuredProposal> {
  const access = await getAccess(documentId)
  if (!access.ok) return access

  let { data, error } = await access.admin
    .from('structured_transaction_proposals')
    .select('id, commands, target_checks, explanation, status')
    .eq('document_id', documentId)
    .eq('tool_call_id', toolCallId)
    .maybeSingle()
  // The tool card can become interactive a fraction of a second before the
  // stream's onFinish callback persists it. Materialize the same proposal
  // here so a fast human click never fails with "proposal not found."
  if (
    !error &&
    !data &&
    fallback?.commands.length &&
    fallback.commands.length <= 50
  ) {
    try {
      await persistStructuredProposal({
        admin: access.admin,
        documentId,
        toolCallId,
        commands: fallback.commands,
        explanation:
          fallback.explanation.trim().slice(0, 240) ||
          'Structured document update',
        createdBy: access.user.id,
      })
      const proposalResult = await access.admin
        .from('structured_transaction_proposals')
        .select('id, commands, target_checks, explanation, status')
        .eq('document_id', documentId)
        .eq('tool_call_id', toolCallId)
        .maybeSingle()
      data = proposalResult.data
      error = proposalResult.error
    } catch (proposalError) {
      return {
        ok: false,
        error:
          proposalError instanceof Error
            ? proposalError.message
            : 'This proposal could not be prepared.',
      }
    }
  }
  if (error || !data) {
    return { ok: false, error: 'This proposal could not be found.' }
  }
  if (data.status !== 'pending' && data.status !== 'conflicted') {
    return { ok: false, error: 'This proposal has already been resolved.' }
  }

  const recoveryVersion = await createVersionAdmin(
    access.admin,
    documentId,
    {
      name: 'Recovery point before Docsmith structured edit',
      author: { name: 'Docsmith' },
      forceNew: true,
    },
  )
  if (!recoveryVersion) {
    return {
      ok: false,
      error:
        'Could not create a recovery point, so Docsmith made no changes.',
    }
  }

  return {
    ok: true,
    proposal: {
      id: data.id,
      commands: data.commands as StructuredCommand[],
      targetChecks: data.target_checks as StructuredTargetCheck[],
      explanation: data.explanation,
    },
  }
}

export async function resolveStructuredProposal(
  documentId: string,
  proposalId: string,
  resolution: {
    status: TransactionProposalStatus
    appliedCommandIndexes?: number[]
    conflicts?: unknown[]
    theme?: StructuredDocumentTheme
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const access = await getAccess(documentId)
  if (!access.ok) return access

  if (resolution.theme && resolution.appliedCommandIndexes?.length) {
    const { error: themeError } = await access.admin
      .from('structured_document_projections')
      .update({ theme: resolution.theme })
      .eq('document_id', documentId)
    if (themeError) return { ok: false, error: themeError.message }
  }

  const { error } = await access.admin
    .from('structured_transaction_proposals')
    .update({
      status: resolution.status,
      accepted_command_indexes: resolution.appliedCommandIndexes || [],
      resolution: { conflicts: resolution.conflicts || [] },
      resolved_at: new Date().toISOString(),
    })
    .eq('id', proposalId)
    .eq('document_id', documentId)
  if (error) return { ok: false, error: error.message }
  if (
    resolution.status === 'conflicted' ||
    resolution.status === 'partially_accepted'
  ) {
    await recordStructuredEditorEvent(access.admin, {
      documentId,
      userId: access.user.id,
      type: 'proposal_conflict',
      detail: {
        proposalId,
        status: resolution.status,
        conflictCount: resolution.conflicts?.length || 0,
      },
    })
  }
  return { ok: true }
}

export async function rejectStructuredProposal(
  documentId: string,
  toolCallId: string,
  fallback?: {
    commands: StructuredCommand[]
    explanation: string
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const access = await getAccess(documentId)
  if (!access.ok) return access
  if (fallback?.commands.length && fallback.commands.length <= 50) {
    const { data: existing } = await access.admin
      .from('structured_transaction_proposals')
      .select('id')
      .eq('document_id', documentId)
      .eq('tool_call_id', toolCallId)
      .maybeSingle()
    if (!existing) {
      try {
        await persistStructuredProposal({
          admin: access.admin,
          documentId,
          toolCallId,
          commands: fallback.commands,
          explanation:
            fallback.explanation.trim().slice(0, 240) ||
            'Structured document update',
          createdBy: access.user.id,
        })
      } catch {
        // A simultaneous stream onFinish may have inserted it first.
      }
    }
  }
  const { error } = await access.admin
    .from('structured_transaction_proposals')
    .update({ status: 'rejected', resolved_at: new Date().toISOString() })
    .eq('document_id', documentId)
    .eq('tool_call_id', toolCallId)
    .in('status', ['pending', 'conflicted'])
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

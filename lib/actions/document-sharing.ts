'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import { generateShareCode } from '@/lib/share-url'
import {
  recordWorkspaceShareEvent,
  requireDocumentShareManager,
} from '@/lib/access/workspace-sharing'

export type DocumentVisibility = 'private' | 'unlisted' | 'public'

export interface DocumentShareSettings {
  visibility: DocumentVisibility
  shareToken: string | null
  shareCode: string | null
  shareCanEdit: boolean
  isOwner: boolean
  canManage: boolean
    workspacePolicy: {
      externalSharing:
        | 'blocked'
        | 'verified_domains'
        | 'admins_only'
        | 'allowed'
      publicLinks: 'blocked' | 'admins_only' | 'allowed'
      linkEditingAllowed: boolean
      canApproveSharing: boolean
    } | null
}

export async function getDocumentShareSettings(
  documentId: string,
): Promise<DocumentShareSettings> {
  const user = await getCachedUser()
  if (!user) throw new Error('Sign in to manage sharing')
  const admin = createAdminClient()
  const context = await requireDocumentShareManager(admin, documentId, user)
  return {
    visibility: context.document.visibility,
    shareToken: context.document.share_token,
    shareCode: context.document.share_code,
    shareCanEdit: context.document.share_can_edit,
    isOwner: context.document.owner_id === user.id,
    canManage: true,
    workspacePolicy: context.workspace
      ? {
          externalSharing: context.workspace.external_sharing_policy,
          publicLinks: context.workspace.public_link_policy,
          linkEditingAllowed: context.workspace.link_editing_allowed,
          canApproveSharing: context.canApproveSharing,
        }
      : null,
  }
}

export async function updateDocumentSharing(
  documentId: string,
  input: {
    visibility: DocumentVisibility
    shareCanEdit?: boolean
  },
): Promise<DocumentShareSettings> {
  const user = await getCachedUser()
  if (!user) throw new Error('Sign in to manage sharing')
  if (!['private', 'unlisted', 'public'].includes(input.visibility)) {
    throw new Error('Invalid visibility')
  }

  const admin = createAdminClient()
  const context = await requireDocumentShareManager(admin, documentId, user)
  if (
    context.workspace &&
    input.visibility !== 'private' &&
    (context.workspace.public_link_policy === 'blocked' ||
      context.workspace.external_sharing_policy === 'blocked' ||
      (context.workspace.public_link_policy === 'admins_only' &&
        !context.canApproveSharing))
  ) {
    throw new Error('Link sharing is blocked by your workspace policy')
  }

  const requestedLinkEdit = Boolean(input.shareCanEdit)
  if (
    requestedLinkEdit &&
    context.workspace &&
    !context.workspace.link_editing_allowed
  ) {
    throw new Error('Link editing is blocked by your workspace policy')
  }

  const shareCode =
    input.visibility === 'private'
      ? context.document.share_code
      : context.document.share_code || generateShareCode()
  const shareToken =
    input.visibility === 'unlisted'
      ? context.document.share_token || crypto.randomUUID()
      : null
  const shareCanEdit =
    input.visibility === 'private' ? false : requestedLinkEdit

  const { error } = await admin
    .from('documents')
    .update({
      visibility: input.visibility,
      share_token: shareToken,
      share_code: shareCode,
      share_can_edit: shareCanEdit,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  if (error) throw new Error('Failed to update sharing')

  await recordWorkspaceShareEvent(
    admin,
    context,
    user.id,
    'document.sharing_updated',
    {
      previous: {
        visibility: context.document.visibility,
        share_can_edit: context.document.share_can_edit,
      },
      current: {
        visibility: input.visibility,
        share_can_edit: shareCanEdit,
      },
    },
  )
  revalidatePath(`/documents/${documentId}`)

  return {
    visibility: input.visibility,
    shareToken,
    shareCode,
    shareCanEdit,
    isOwner: context.document.owner_id === user.id,
    canManage: true,
    workspacePolicy: context.workspace
      ? {
          externalSharing: context.workspace.external_sharing_policy,
          publicLinks: context.workspace.public_link_policy,
          linkEditingAllowed: context.workspace.link_editing_allowed,
          canApproveSharing: context.canApproveSharing,
        }
      : null,
  }
}

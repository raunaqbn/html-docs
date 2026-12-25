import { reviewEvent } from '@/lib/review-events'
import type { User } from '@supabase/supabase-js'
import { revalidatePath, revalidateTag } from 'next/cache'
import type { createAdminClient } from '@/lib/supabase/admin'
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
    externalSharing: 'blocked' | 'verified_domains' | 'admins_only' | 'allowed'
    publicLinks: 'blocked' | 'admins_only' | 'allowed'
    linkEditingAllowed: boolean
    canApproveSharing: boolean
  } | null
}

export async function getDocumentShareSettingsAdmin(
  admin: ReturnType<typeof createAdminClient>,
  user: User,
  documentId: string,
): Promise<DocumentShareSettings> {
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

export async function updateDocumentSharingAdmin(
  admin: ReturnType<typeof createAdminClient>,
  user: User,
  documentId: string,
  input: {
    visibility: DocumentVisibility
    shareCanEdit?: boolean
  },
): Promise<DocumentShareSettings> {
  if (!['private', 'unlisted', 'public'].includes(input.visibility)) {
    throw new Error('Invalid visibility')
  }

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

  if (context.document.visibility === 'private' && input.visibility !== 'private') {
    reviewEvent('document_shared')
  }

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
  // Sharing revocation must expire cached access immediately (no stale-while-revalidate).
  revalidateTag(`doc:${documentId}`, { expire: 0 })
  if (shareCode) revalidateTag(`share-code:${shareCode}`, { expire: 0 })
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  if (shareCode) revalidatePath(`/s/${shareCode}`)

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

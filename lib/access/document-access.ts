import type { createAdminClient } from '@/lib/supabase/admin'
import { effectiveFolderAccessForDoc } from '@/lib/access/folder-access'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'
import { resolveDirectDocumentAccess } from '@/lib/access/document-access-policy'

type AdminClient = ReturnType<typeof createAdminClient>

export interface DocumentRealtimeAccess {
  exists: boolean
  canView: boolean
  canEdit: boolean
  editorEngine: 'regions' | 'structured' | null
}

/**
 * Central permission resolver for realtime rooms and structured mutations.
 * It mirrors page-level owner/collaborator/folder/workspace/link access while
 * keeping anonymous room access read-only unless the guest presents the exact
 * token/code for a link whose owner explicitly enabled editing.
 */
export async function resolveDocumentRealtimeAccess(
  admin: AdminClient,
  documentId: string,
  viewer: {
    userId?: string | null
    email?: string | null
    isSystemAdmin?: boolean
    shareCredential?: string | null
  },
): Promise<DocumentRealtimeAccess> {
  const { data: document } = await admin
    .from('documents')
    .select(
      'id, owner_id, visibility, share_token, share_code, share_can_edit, folder_id, workspace_id, editor_engine',
    )
    .eq('id', documentId)
    .maybeSingle()

  if (!document) {
    return { exists: false, canView: false, canEdit: false, editorEngine: null }
  }

  let collaboratorRole: string | null = null
  if (viewer.userId) {
    const { data } = await admin
      .from('document_collaborators')
      .select('role')
      .eq('document_id', documentId)
      .eq('user_id', viewer.userId)
      .maybeSingle()
    collaboratorRole = data?.role ?? null
  }
  if (!collaboratorRole && viewer.email) {
    const { data } = await admin
      .from('document_collaborators')
      .select('role')
      .eq('document_id', documentId)
      .eq('email', viewer.email)
      .maybeSingle()
    collaboratorRole = data?.role ?? null
  }

  const credential = viewer.shareCredential || null
  const direct = resolveDirectDocumentAccess(
    {
      ownerId: document.owner_id,
      visibility: document.visibility,
      shareToken: document.share_token,
      shareCode: document.share_code,
      shareCanEdit: document.share_can_edit,
    },
    {
      userId: viewer.userId,
      isSystemAdmin: viewer.isSystemAdmin,
      shareCredential: credential,
      collaboratorRole,
    },
  )
  let { canView, canEdit } = direct

  if (document.folder_id) {
    const folderAccess = await effectiveFolderAccessForDoc(
      admin,
      { folder_id: document.folder_id },
      {
        userId: viewer.userId,
        email: viewer.email,
        token: credential,
      },
    )
    canView ||= folderAccess.canView
    canEdit ||= folderAccess.canEdit && !!viewer.userId
  }

  if (document.workspace_id && viewer.userId) {
    const workspaceAccess = await effectiveWorkspaceAccessForDoc(
      admin,
      { workspace_id: document.workspace_id },
      { userId: viewer.userId, email: viewer.email },
    )
    canView ||= workspaceAccess.canView
    canEdit ||= workspaceAccess.canEdit
  }

  return {
    exists: true,
    canView,
    canEdit,
    editorEngine:
      document.editor_engine === 'structured' ? 'structured' : 'regions',
  }
}

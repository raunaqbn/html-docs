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
  regionSyncEngine: 'legacy' | 'yjs' | null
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
    ssoProviderId?: string | null
    allowServiceCredential?: boolean
  },
): Promise<DocumentRealtimeAccess> {
  const { data: document } = await admin
    .from('documents')
    .select(
      'id, owner_id, parent_document_id, visibility, share_token, share_code, share_can_edit, folder_id, workspace_id, editor_engine, region_sync_engine',
    )
    .eq('id', documentId)
    .maybeSingle()

  if (!document) {
    return {
      exists: false,
      canView: false,
      canEdit: false,
      editorEngine: null,
      regionSyncEngine: null,
    }
  }

  const rootId = document.parent_document_id || document.id
  const { data: rootDocument } =
    rootId === document.id
      ? { data: document }
      : await admin
          .from('documents')
          .select(
            'id, owner_id, parent_document_id, visibility, share_token, share_code, share_can_edit, folder_id, workspace_id, editor_engine, region_sync_engine',
          )
          .eq('id', rootId)
          .maybeSingle()
  const accessDocumentIds = Array.from(new Set([document.id, rootId]))

  const roleRank = (role: string | null): number => {
    if (role === 'admin') return 3
    if (role === 'editor') return 2
    if (role) return 1
    return 0
  }
  let collaboratorRole: string | null = null
  const keepStrongestRole = (rows: Array<{ role: string }> | null) => {
    for (const row of rows || []) {
      if (roleRank(row.role) > roleRank(collaboratorRole)) {
        collaboratorRole = row.role
      }
    }
  }
  if (viewer.userId) {
    const { data } = await admin
      .from('document_collaborators')
      .select('role')
      .in('document_id', accessDocumentIds)
      .eq('user_id', viewer.userId)
    keepStrongestRole(data)
  }
  if (viewer.email) {
    const { data } = await admin
      .from('document_collaborators')
      .select('role')
      .in('document_id', accessDocumentIds)
      .ilike('email', viewer.email)
    keepStrongestRole(data)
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

  // Tabs are pages inside one document, not independent share boundaries.
  // Existing children may predate metadata inheritance, so always honor the
  // root document's owner, collaborators, visibility, and share credential.
  if (rootDocument && rootDocument.id !== document.id) {
    const rootDirect = resolveDirectDocumentAccess(
      {
        ownerId: rootDocument.owner_id,
        visibility: rootDocument.visibility,
        shareToken: rootDocument.share_token,
        shareCode: rootDocument.share_code,
        shareCanEdit: rootDocument.share_can_edit,
      },
      {
        userId: viewer.userId,
        isSystemAdmin: viewer.isSystemAdmin,
        shareCredential: credential,
        collaboratorRole,
      },
    )
    canView ||= rootDirect.canView
    canEdit ||= rootDirect.canEdit
  }

  const folderId = document.folder_id || rootDocument?.folder_id
  if (folderId) {
    const folderAccess = await effectiveFolderAccessForDoc(
      admin,
      { folder_id: folderId },
      {
        userId: viewer.userId,
        email: viewer.email,
        token: credential,
      },
    )
    canView ||= folderAccess.canView
    canEdit ||= folderAccess.canEdit && !!viewer.userId
  }

  const workspaceId = document.workspace_id || rootDocument?.workspace_id
  if (workspaceId && viewer.userId) {
    const workspaceAccess = await effectiveWorkspaceAccessForDoc(
      admin,
      { workspace_id: workspaceId },
      {
        userId: viewer.userId,
        email: viewer.email,
        ssoProviderId: viewer.ssoProviderId,
        allowServiceCredential: viewer.allowServiceCredential,
      },
    )
    const membershipWithoutSso = await effectiveWorkspaceAccessForDoc(
      admin,
      { workspace_id: workspaceId },
      {
        userId: viewer.userId,
        email: viewer.email,
        ssoProviderId: viewer.ssoProviderId,
        allowServiceCredential: true,
      },
    )
    const isWorkspaceIdentity =
      document.owner_id === viewer.userId ||
      rootDocument?.owner_id === viewer.userId ||
      membershipWithoutSso.canView

    if (
      isWorkspaceIdentity &&
      !workspaceAccess.canView &&
      !viewer.isSystemAdmin &&
      !viewer.allowServiceCredential
    ) {
      canView = false
      canEdit = false
    } else {
      canView ||= workspaceAccess.canView
      canEdit ||= workspaceAccess.canEdit
    }
  }

  return {
    exists: true,
    canView,
    canEdit,
    editorEngine:
      document.editor_engine === 'structured' ? 'structured' : 'regions',
    regionSyncEngine:
      document.region_sync_engine === 'yjs' ? 'yjs' : 'legacy',
  }
}

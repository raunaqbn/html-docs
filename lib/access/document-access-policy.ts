export interface DirectDocumentPolicyInput {
  ownerId: string | null
  visibility: string | null
  shareToken: string | null
  shareCode: string | null
  shareCanEdit: boolean | null
}

export interface DirectDocumentViewer {
  userId?: string | null
  isSystemAdmin?: boolean
  shareCredential?: string | null
  collaboratorRole?: string | null
}

/**
 * Pure direct-document policy used by Liveblocks authorization. Folder and
 * workspace inheritance are additive and resolved separately.
 */
export function resolveDirectDocumentAccess(
  document: DirectDocumentPolicyInput,
  viewer: DirectDocumentViewer,
): { canView: boolean; canEdit: boolean; tokenMatches: boolean } {
  const isOwner = !!viewer.userId && document.ownerId === viewer.userId
  if (viewer.isSystemAdmin || isOwner) {
    return { canView: true, canEdit: true, tokenMatches: false }
  }

  const credential = viewer.shareCredential || null
  const tokenMatches =
    !!credential &&
    (credential === document.shareToken || credential === document.shareCode)
  const publicLink = document.visibility === 'public'
  const unlistedLink =
    document.visibility === 'unlisted' &&
    (!document.shareToken || tokenMatches)
  const collaboratorCanView = Boolean(viewer.collaboratorRole)
  const collaboratorCanEdit =
    viewer.collaboratorRole === 'editor' ||
    viewer.collaboratorRole === 'admin'

  const canView =
    collaboratorCanView || publicLink || unlistedLink || tokenMatches
  const tokenScopedGuestEdit =
    !viewer.userId && tokenMatches && document.shareCanEdit === true
  const authenticatedLinkEdit =
    Boolean(viewer.userId) && canView && document.shareCanEdit === true

  return {
    canView,
    canEdit:
      collaboratorCanEdit || authenticatedLinkEdit || tokenScopedGuestEdit,
    tokenMatches,
  }
}

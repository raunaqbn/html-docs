import type { WorkspaceRole } from '@/lib/workspace-types'

export function workspaceRetrievalDenial(input: {
  knowledgeScope: 'document' | 'workspace'
  userId: string | null
  workspaceId?: string | null
  role?: WorkspaceRole | null
}): string | null {
  if (input.knowledgeScope !== 'workspace') {
    return 'Workspace retrieval is disabled for this turn.'
  }
  if (!input.userId) {
    return 'Sign in and join the workspace to search it.'
  }
  if (input.workspaceId === null) {
    return 'This document is not part of a workspace.'
  }
  if (input.role === null) {
    return 'You are not a member of this workspace.'
  }
  return null
}

import type { WorkspaceRole } from '@/lib/workspace-types'
import type { DocsmithKnowledgeScope } from '@/lib/search/knowledge-scope'

export function libraryRetrievalDenial(input: {
  knowledgeScope: DocsmithKnowledgeScope
  userId: string | null
}): string | null {
  if (input.knowledgeScope !== 'library') {
    return 'Personal-library retrieval is disabled for this turn.'
  }
  if (!input.userId) {
    return 'Sign in to search all of your documents.'
  }
  return null
}

export function workspaceRetrievalDenial(input: {
  knowledgeScope: DocsmithKnowledgeScope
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

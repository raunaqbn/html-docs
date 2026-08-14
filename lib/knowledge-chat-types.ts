import type { WorkspaceAskSource } from '@/lib/workspace-types'

export interface KnowledgeChatThread {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}
export interface KnowledgeChatMessage {
  id: string
  threadId: string
  role: 'user' | 'assistant'
  content: string
  sources: WorkspaceAskSource[]
  mode: 'generated' | 'extractive' | null
  feedback: 'helpful' | 'not_helpful' | null
  createdAt: string
}

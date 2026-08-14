'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import type {
  KnowledgeChatMessage,
  KnowledgeChatThread,
} from '@/lib/knowledge-chat-types'
import type { WorkspaceAskSource } from '@/lib/workspace-types'

function mapThread(row: {
  id: string
  title: string
  created_at: string
  updated_at: string
}): KnowledgeChatThread {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapMessage(row: {
  id: string
  thread_id: string
  role: string
  content: string
  sources: unknown
  answer_mode: string | null
  feedback: string | null
  created_at: string
}): KnowledgeChatMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role === 'assistant' ? 'assistant' : 'user',
    content: row.content,
    sources: Array.isArray(row.sources)
      ? row.sources as WorkspaceAskSource[]
      : [],
    mode:
      row.answer_mode === 'generated' || row.answer_mode === 'extractive'
        ? row.answer_mode
        : null,
    feedback:
      row.feedback === 'helpful' || row.feedback === 'not_helpful'
        ? row.feedback
        : null,
    createdAt: row.created_at,
  }
}

async function requireUser() {
  const user = await getCachedUser()
  if (!user) throw new Error('Not signed in')
  return user
}

export async function listPersonalKnowledgeThreads(
  limit = 60,
): Promise<KnowledgeChatThread[]> {
  const user = await requireUser()
  const { data, error } = await createAdminClient()
    .from('knowledge_chat_threads')
    .select('id, title, created_at, updated_at')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100))
  if (error) {
    console.error('[knowledge-chat] threads unavailable:', error.message)
    return []
  }
  return (data ?? []).map(mapThread)
}

/** Search all retained personal conversations, not only the recent rail page. */
export async function searchPersonalKnowledgeThreads(
  query: string,
  limit = 50,
): Promise<KnowledgeChatThread[]> {
  const user = await requireUser()
  const normalized = query.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!normalized) return []
  const { data, error } = await createAdminClient()
    .from('knowledge_chat_threads')
    .select('id, title, created_at, updated_at')
    .eq('user_id', user.id)
    .ilike('title', `%${normalized}%`)
    .order('updated_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100))
  if (error) throw new Error('Could not search conversations')
  return (data ?? []).map(mapThread)
}

export async function getPersonalKnowledgeThread(
  threadId: string,
): Promise<{ thread: KnowledgeChatThread; messages: KnowledgeChatMessage[] } | null> {
  const user = await requireUser()
  const admin = createAdminClient()
  const { data: thread, error } = await admin
    .from('knowledge_chat_threads')
    .select('id, title, created_at, updated_at')
    .eq('id', threadId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (error || !thread) return null

  const { data: messages, error: messagesError } = await admin
    .from('knowledge_chat_messages')
    .select('id, thread_id, role, content, sources, answer_mode, feedback, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
  if (messagesError) throw new Error('Could not load this conversation')
  return {
    thread: mapThread(thread),
    messages: (messages ?? []).map(mapMessage),
  }
}

export async function renamePersonalKnowledgeThread(
  threadId: string,
  title: string,
): Promise<void> {
  const user = await requireUser()
  const nextTitle = title.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (!nextTitle) throw new Error('Conversation title cannot be empty')
  const { error } = await createAdminClient()
    .from('knowledge_chat_threads')
    .update({ title: nextTitle, updated_at: new Date().toISOString() })
    .eq('id', threadId)
    .eq('user_id', user.id)
  if (error) throw new Error('Could not rename this conversation')
  revalidatePath('/ask')
}

export async function deletePersonalKnowledgeThread(
  threadId: string,
): Promise<void> {
  const user = await requireUser()
  const { error } = await createAdminClient()
    .from('knowledge_chat_threads')
    .delete()
    .eq('id', threadId)
    .eq('user_id', user.id)
  if (error) throw new Error('Could not delete this conversation')
  revalidatePath('/ask')
}

export async function setKnowledgeChatMessageFeedback(
  messageId: string,
  feedback: 'helpful' | 'not_helpful',
): Promise<void> {
  const user = await requireUser()
  const admin = createAdminClient()
  const { data: message } = await admin
    .from('knowledge_chat_messages')
    .select('thread_id, knowledge_chat_threads!inner(user_id)')
    .eq('id', messageId)
    .eq('knowledge_chat_threads.user_id', user.id)
    .maybeSingle()
  if (!message) throw new Error('Message not found')
  const { error } = await admin
    .from('knowledge_chat_messages')
    .update({ feedback, feedback_at: new Date().toISOString() })
    .eq('id', messageId)
    .eq('thread_id', message.thread_id)
  if (error) throw new Error('Could not save feedback')
}

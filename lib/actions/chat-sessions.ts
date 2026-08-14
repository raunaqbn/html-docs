'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { chatSessionTitle, matchingChatPreview } from '@/lib/chat/session-display'

// ── Types ──────────────────────────────────────────────────────────

export type ChatSession = {
  id: string
  user_id: string | null
  title: string
  document_id: string | null
  created_at: string
  updated_at: string
  match_preview?: string | null
}

export type ChatSessionMessage = {
  id: string
  session_id: string
  role: 'user' | 'assistant'
  content: string
  parts: unknown
  user_id: string | null
  created_at: string
}

export type ChatSessionCreation = {
  tool_call_id: string
  document_id: string
}

// ── Session CRUD ───────────────────────────────────────────────────

/** List the user's chat sessions, most recent first. */
export async function listChatSessions(
  limit = 50,
): Promise<ChatSession[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('chat_sessions')
    .select('*')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(limit)
  if (error) {
    console.error('[chat-sessions] listChatSessions failed:', error)
    throw new Error('Could not load conversations.')
  }
  return (data ?? []) as ChatSession[]
}

/** Search the user's recent sessions by title or message content. */
export async function searchChatSessions(
  query: string,
  limit = 50,
): Promise<ChatSession[]> {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) return listChatSessions(limit)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const { data: sessions, error } = await admin
    .from('chat_sessions')
    .select('*')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(100)
  if (error) {
    console.error('[chat-sessions] searchChatSessions session query failed:', error)
    throw new Error('Could not search conversations.')
  }
  if (!sessions?.length) return []

  const ids = sessions.map((session) => session.id)
  const { data: messages, error: messageError } = await admin
    .from('chat_session_messages')
    .select('session_id, content')
    .in('session_id', ids)
    .order('created_at', { ascending: false })
  if (messageError) {
    console.error('[chat-sessions] searchChatSessions message query failed:', messageError)
    throw new Error('Could not search conversations.')
  }

  const previewsBySession = new Map<string, string>()
  for (const message of messages ?? []) {
    if (previewsBySession.has(message.session_id)) continue
    const preview = matchingChatPreview(message.content, normalized)
    if (preview) previewsBySession.set(message.session_id, preview)
  }

  return (sessions as ChatSession[])
    .filter(
      (session) =>
        session.title.toLocaleLowerCase().includes(normalized) ||
        previewsBySession.has(session.id),
    )
    .map((session) => ({
      ...session,
      match_preview: previewsBySession.get(session.id) ?? null,
    }))
    .slice(0, limit)
}

/** Create a new chat session. Returns the session. */
export async function createChatSession(
  title?: string,
): Promise<ChatSession | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('chat_sessions')
    .insert({
      user_id: user?.id ?? null,
      title: chatSessionTitle(title),
    })
    .select()
    .single()
  if (error) {
    console.error('[chat-sessions] createChatSession failed:', error)
    return null
  }
  return data as ChatSession
}

/** Load one user-owned session, including its linked created document. */
export async function getChatSession(
  sessionId: string,
): Promise<ChatSession | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('chat_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (error) {
    console.error('[chat-sessions] getChatSession failed:', error)
    return null
  }
  return data as ChatSession | null
}

export async function getChatSessionCreations(
  sessionId: string,
): Promise<ChatSessionCreation[]> {
  const session = await getChatSession(sessionId)
  if (!session) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('chat_session_creations')
    .select('tool_call_id, document_id')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })
  if (error) {
    console.error('[chat-sessions] getChatSessionCreations failed:', error)
    return []
  }
  return (data ?? []) as ChatSessionCreation[]
}

/** Update session title. */
export async function updateChatSessionTitle(
  sessionId: string,
  title: string,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Sign in to rename chats.')

  const cleanTitle = title.trim().replace(/\s+/g, ' ').slice(0, 100)
  if (!cleanTitle) throw new Error('Chat title cannot be empty.')
  const admin = createAdminClient()
  const { error } = await admin
    .from('chat_sessions')
    .update({ title: cleanTitle, updated_at: new Date().toISOString() })
    .eq('id', sessionId)
    .eq('user_id', user.id)
  if (error) {
    console.error('[chat-sessions] updateChatSessionTitle failed:', error)
    throw new Error('Failed to rename conversation.')
  }
}

/** Link a session to a created document. */
export async function linkSessionToDocument(
  sessionId: string,
  documentId: string,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Sign in to link a chat to a document.')

  const admin = createAdminClient()
  const { data: ownedDocument, error: documentError } = await admin
    .from('documents')
    .select('id')
    .eq('id', documentId)
    .eq('owner_id', user.id)
    .maybeSingle()
  if (documentError || !ownedDocument) {
    console.error('[chat-sessions] linkSessionToDocument document check failed:', documentError)
    throw new Error('Created document was not found for this account.')
  }

  const { data, error } = await admin
    .from('chat_sessions')
    .update({
      document_id: documentId,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle()
  if (error || !data) {
    console.error('[chat-sessions] linkSessionToDocument failed:', error)
    throw new Error('Failed to link chat to the created document.')
  }
}

/** Record exactly which create-document tool call produced a document. */
export async function recordChatSessionCreation(
  sessionId: string,
  toolCallId: string,
  documentId: string,
): Promise<void> {
  const cleanToolCallId = toolCallId.trim().slice(0, 200)
  if (!cleanToolCallId) throw new Error('Missing creation tool call ID.')

  await linkSessionToDocument(sessionId, documentId)
  const admin = createAdminClient()
  const { error } = await admin.from('chat_session_creations').upsert(
    {
      session_id: sessionId,
      tool_call_id: cleanToolCallId,
      document_id: documentId,
    },
    { onConflict: 'session_id,tool_call_id' },
  )
  if (error) {
    console.error('[chat-sessions] recordChatSessionCreation failed:', error)
    throw new Error('Failed to save the created-document state.')
  }
}

/** Delete a chat session and its messages (cascade). */
export async function deleteChatSession(
  sessionId: string,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Sign in to delete chats.')
  const admin = createAdminClient()
  const { error } = await admin
    .from('chat_sessions')
    .delete()
    .eq('id', sessionId)
    .eq('user_id', user.id)
  if (error) {
    console.error('[chat-sessions] deleteChatSession failed:', error)
    throw new Error('Failed to delete conversation.')
  }
}

// ── Messages ───────────────────────────────────────────────────────

/** Get all messages for a session. */
export async function getChatSessionMessages(
  sessionId: string,
): Promise<ChatSessionMessage[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const { data: session } = await admin
    .from('chat_sessions')
    .select('id')
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (!session) return []

  const { data, error } = await admin
    .from('chat_session_messages')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })
  if (error) {
    console.error('[chat-sessions] getChatSessionMessages failed:', error)
    return []
  }
  return (data ?? []) as ChatSessionMessage[]
}

/** Persist messages for a session. Called from the API route onFinish. */
export async function saveChatSessionMessages(
  sessionId: string,
  messages: Array<{
    role: 'user' | 'assistant'
    content: string
    parts: unknown
    user_id: string | null
  }>,
): Promise<void> {
  if (!messages.length) return
  const admin = createAdminClient()
  const rows = messages.map((m) => ({
    session_id: sessionId,
    ...m,
  }))
  const { error } = await admin
    .from('chat_session_messages')
    .insert(rows)
  if (error) {
    console.error('[chat-sessions] saveChatSessionMessages failed:', error)
  }

  // Touch the session's updated_at so it floats to the top of the list.
  await admin
    .from('chat_sessions')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', sessionId)
}

/** Copy session messages into ai_chat_messages after the session is linked. */
export async function copyChatSessionMessagesToDocument(
  sessionId: string,
  documentId: string,
): Promise<void> {
  const admin = createAdminClient()
  const session = await getChatSession(sessionId)
  if (!session || session.document_id !== documentId) {
    throw new Error('Chat is not linked to this document.')
  }

  // Get session messages
  const { data: msgs, error: fetchErr } = await admin
    .from('chat_session_messages')
    .select('role, content, parts, user_id')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true })
  if (fetchErr || !msgs?.length) return

  // Insert into the document's chat history
  const rows = msgs.map((m: { role: string; content: string; parts: unknown; user_id: string | null }) => ({
    document_id: documentId,
    role: m.role,
    content: m.content,
    parts: m.parts,
    user_id: m.user_id,
  }))
  const { error: insertErr } = await admin
    .from('ai_chat_messages')
    .insert(rows)
  if (insertErr) {
    console.error('[chat-sessions] copyChatSessionMessagesToDocument insert failed:', insertErr)
    throw new Error('Failed to copy chat history into the document.')
  }
}

/** Backward-compatible combined operation used by older callers. */
export async function migrateSessionToDocument(
  sessionId: string,
  documentId: string,
): Promise<void> {
  await linkSessionToDocument(sessionId, documentId)
  await copyChatSessionMessagesToDocument(sessionId, documentId)
}

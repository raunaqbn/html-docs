import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { retrieve } from '@/lib/search/retrieve'
import { answerFromKnowledge } from '@/lib/search/answer'
import { durableRateLimit } from '@/lib/rate-limit-durable'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Sign in to ask your HTML Docs.' }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as {
    question?: unknown
    threadId?: unknown
  } | null
  const question = typeof body?.question === 'string' ? body.question.trim() : ''
  const requestedThreadId = typeof body?.threadId === 'string'
    ? body.threadId.trim()
    : ''
  if (question.length < 2) {
    return NextResponse.json(
      { error: 'Enter a question with at least two characters.' },
      { status: 400 },
    )
  }
  if (question.length > 500) {
    return NextResponse.json(
      { error: 'Keep questions under 500 characters.' },
      { status: 400 },
    )
  }

  const limited = await durableRateLimit(`personal-ask:${user.id}`, 60, 60)
  if (!limited.ok) {
    return NextResponse.json(
      { error: 'Too many questions. Wait a moment and try again.' },
      { status: 429 },
    )
  }

  const admin = createAdminClient()
  let createdThread = false
  let thread: {
    id: string
    title: string
    created_at: string
    updated_at: string
  } | null = null

  if (requestedThreadId) {
    const { data } = await admin
      .from('knowledge_chat_threads')
      .select('id, title, created_at, updated_at')
      .eq('id', requestedThreadId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!data) {
      return NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })
    }
    thread = data
    createdThread = true
  }

  const { data: historyRows, error: historyError } = thread
    ? await admin
        .from('knowledge_chat_messages')
        .select('role, content')
        .eq('thread_id', thread.id)
        .order('created_at', { ascending: false })
        .limit(10)
    : { data: [], error: null }
  if (historyError) {
    return NextResponse.json({ error: 'Could not load this conversation.' }, { status: 500 })
  }

  const history = (historyRows ?? []).reverse()
  const priorUserQuestions = history
    .filter((message) => message.role === 'user')
    .slice(-3)
    .map((message) => message.content)
  const retrievalQuestion = [...priorUserQuestions, question]
    .join('\n')
    .slice(-1_200)
  const conversation = history
    .map((message) => `${message.role === 'assistant' ? 'ASSISTANT' : 'USER'}: ${message.content}`)
    .join('\n\n')
    .slice(-6_000)

  const hits = await retrieve(
    { kind: 'workspace', ownerId: user.id },
    retrievalQuestion,
    12,
  )
  const result = await answerFromKnowledge(question, hits, { conversation })

  if (!thread) {
    const title = question.replace(/\s+/g, ' ').slice(0, 80)
    const { data, error } = await admin
      .from('knowledge_chat_threads')
      .insert({ user_id: user.id, title })
      .select('id, title, created_at, updated_at')
      .single()
    if (error || !data) {
      console.error('[personal-ask] thread save failed:', error?.message)
      return NextResponse.json({ error: 'Could not save this conversation.' }, { status: 500 })
    }
    thread = data
  }

  const userCreatedAt = new Date().toISOString()
  const assistantCreatedAt = new Date(Date.now() + 1).toISOString()
  const { data: savedMessages, error: saveError } = await admin
    .from('knowledge_chat_messages')
    .insert([
      {
        thread_id: thread.id,
        role: 'user',
        content: question,
        sources: [],
        answer_mode: null,
        created_at: userCreatedAt,
      },
      {
        thread_id: thread.id,
        role: 'assistant',
        content: result.answer,
        sources: result.sources,
        answer_mode: result.mode,
        created_at: assistantCreatedAt,
      },
    ])
    .select('id, thread_id, role, content, sources, answer_mode, feedback, created_at')
  if (saveError || !savedMessages || savedMessages.length !== 2) {
    console.error('[personal-ask] message save failed:', saveError?.message)
    if (createdThread) {
      const { error: cleanupError } = await admin
        .from('knowledge_chat_threads')
        .delete()
        .eq('id', thread.id)
        .eq('user_id', user.id)
      if (cleanupError) {
        console.error('[personal-ask] empty thread cleanup failed:', cleanupError.message)
      }
    }
    return NextResponse.json({ error: 'Could not save this answer.' }, { status: 500 })
  }

  const updatedAt = assistantCreatedAt
  await admin
    .from('knowledge_chat_threads')
    .update({ updated_at: updatedAt })
    .eq('id', thread.id)
    .eq('user_id', user.id)

  const userMessage = savedMessages.find((message) => message.role === 'user')!
  const assistantMessage = savedMessages.find((message) => message.role === 'assistant')!

  return NextResponse.json(
    {
      thread: {
        id: thread.id,
        title: thread.title,
        createdAt: thread.created_at,
        updatedAt,
      },
      userMessage: {
        id: userMessage.id,
        threadId: userMessage.thread_id,
        role: 'user',
        content: userMessage.content,
        sources: [],
        mode: null,
        feedback: null,
        createdAt: userMessage.created_at,
      },
      assistantMessage: {
        id: assistantMessage.id,
        threadId: assistantMessage.thread_id,
        role: 'assistant',
        content: assistantMessage.content,
        sources: assistantMessage.sources ?? [],
        mode: assistantMessage.answer_mode,
        feedback: assistantMessage.feedback ?? null,
        createdAt: assistantMessage.created_at,
      },
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}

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

  const body = (await req.json().catch(() => null)) as { question?: unknown } | null
  const question = typeof body?.question === 'string' ? body.question.trim() : ''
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

  const hits = await retrieve({ kind: 'workspace', ownerId: user.id }, question, 12)
  const result = await answerFromKnowledge(question, hits)
  const { data: saved, error: saveError } = await createAdminClient()
    .from('workspace_ask_queries')
    .insert({
      user_id: user.id,
      question,
      answer: result.answer,
      sources: result.sources,
      answer_mode: result.mode,
    })
    .select('id, created_at')
    .single()
  if (saveError) {
    console.error('[personal-ask] history save failed:', saveError.message)
  }

  return NextResponse.json(
    {
      id: saved?.id ?? null,
      question,
      ...result,
      createdAt: saved?.created_at ?? new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { workspaceRoleForUser } from '@/lib/access/workspace-access'
import { retrieve } from '@/lib/search/retrieve'
import { answerFromKnowledge } from '@/lib/search/answer'
import { durableRateLimit } from '@/lib/rate-limit-durable'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: workspaceId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Sign in to ask this workspace.' }, { status: 401 })
  }

  const body = (await req.json().catch(() => null)) as { question?: unknown } | null
  const question = typeof body?.question === 'string' ? body.question.trim() : ''
  if (question.length < 2) {
    return NextResponse.json({ error: 'Enter a question with at least two characters.' }, { status: 400 })
  }
  if (question.length > 500) {
    return NextResponse.json({ error: 'Keep questions under 500 characters.' }, { status: 400 })
  }

  const admin = createAdminClient()
  const rawProviderId = user.app_metadata?.sso_provider_id
  const role = await workspaceRoleForUser(admin, {
    userId: user.id,
    email: user.email,
    workspaceId,
    ssoProviderId: typeof rawProviderId === 'string' ? rawProviderId : null,
  })
  if (!role) {
    return NextResponse.json({ error: 'Workspace not found.' }, { status: 404 })
  }

  const limited = await durableRateLimit(`workspace-ask:${user.id}`, 60, 60)
  if (!limited.ok) {
    return NextResponse.json(
      { error: 'Too many questions. Wait a moment and try again.' },
      { status: 429 },
    )
  }

  const hits = await retrieve({ kind: 'workspace-org', workspaceId }, question, 12)
  const result = await answerFromKnowledge(question, hits)

  const { data: saved, error: saveError } = await admin
    .from('workspace_ask_queries')
    .insert({
      workspace_id: workspaceId,
      user_id: user.id,
      question,
      answer: result.answer,
      sources: result.sources,
      answer_mode: result.mode,
    })
    .select('id, created_at')
    .single()
  if (saveError) {
    // The answer remains useful on deployments where workspace_ask.sql has
    // not landed yet; history simply stays disabled until migration time.
    console.error('[workspace-ask] history save failed:', saveError.message)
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

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'

/**
 * GET /api/v1/workspaces — list the workspaces the agent key's user belongs to
 * (explicit membership by user_id/email, or a verified email domain). Each entry
 * includes a ready-to-use `search_url` so an agent can immediately query the
 * workspace's knowledge.
 *
 * Auth: agent API key (Authorization: Bearer hdk_…).
 */

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, 'Requires an agent API key.')
  const rl = checkRateLimit(auth.credentialId, 'read')
  if (!rl.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

  const admin = createAdminClient()
  const { data: keyUser } = await admin
    .from('users')
    .select('email')
    .eq('id', auth.userId)
    .maybeSingle()
  const email = (keyUser?.email ?? '').toLowerCase()

  const ids = new Set<string>()
  const { data: byUser } = await admin
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', auth.userId)
    .neq('status', 'suspended')
  for (const r of byUser ?? []) ids.add(r.workspace_id)

  if (email) {
    const { data: byEmail } = await admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('email', email)
      .is('user_id', null)
      .neq('status', 'suspended')
    for (const r of byEmail ?? []) ids.add(r.workspace_id)

    const domain = email.slice(email.lastIndexOf('@') + 1)
    if (domain) {
      const { data: byDomain } = await admin
        .from('workspace_domains')
        .select('workspace_id')
        .eq('domain', domain)
        .eq('auto_join', true)
        .not('verified_at', 'is', null)
      for (const r of byDomain ?? []) ids.add(r.workspace_id)
    }
  }

  if (ids.size === 0) return NextResponse.json({ workspaces: [] })

  const { data } = await admin
    .from('workspaces')
    .select('id, name, slug, owner_id, created_at')
    .in('id', Array.from(ids))
    .order('created_at', { ascending: true })

  return NextResponse.json({
    workspaces: (data ?? []).map((w) => ({
      id: w.id,
      name: w.name,
      slug: w.slug,
      search_url: `/api/v1/search?workspace=${encodeURIComponent(w.slug)}&q=`,
    })),
  })
}

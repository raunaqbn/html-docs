import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { workspaceRoleForUser } from '@/lib/access/workspace-access'
import { resolveAccountAuth } from '../../_auth'
import { jsonError } from '../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'

/**
 * GET /api/v1/workspaces/:id — workspace details + the caller's role + roster,
 * for any member (explicit or verified-domain). 404 if the caller isn't a
 * member (existence is never leaked).
 *
 * Auth: agent API key.
 */

export const dynamic = 'force-dynamic'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, 'Requires an agent API key.')
  const rl = checkRateLimit(auth.credentialId, 'read')
  if (!rl.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

  const admin = createAdminClient()
  const { data: ws } = await admin
    .from('workspaces')
    .select('id, name, slug, owner_id, created_at')
    .eq('id', id)
    .maybeSingle()
  if (!ws) return jsonError(404, 'Workspace not found.')

  const { data: keyUser } = await admin
    .from('users')
    .select('email')
    .eq('id', auth.userId)
    .maybeSingle()
  const role = await workspaceRoleForUser(admin, {
    userId: auth.userId,
    email: keyUser?.email ?? null,
    workspaceId: ws.id,
    allowServiceCredential: true,
  })
  // 404 (not 403) for non-members — don't leak that the workspace exists.
  if (!role) return jsonError(404, 'Workspace not found.')

  const { data: members } = await admin
    .from('workspace_members')
    .select('email, role, user_id')
    .eq('workspace_id', ws.id)
    .order('created_at', { ascending: true })

  return NextResponse.json({
    id: ws.id,
    name: ws.name,
    slug: ws.slug,
    role,
    search_url: `/api/v1/search?workspace=${encodeURIComponent(ws.slug)}&q=`,
    members: (members ?? []).map((m) => ({
      email: m.email,
      role: m.role,
      pending: m.user_id == null,
    })),
  })
}

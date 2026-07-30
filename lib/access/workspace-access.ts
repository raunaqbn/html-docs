/**
 * Workspace membership resolver — the single source of truth for "is this user
 * a member of this workspace, and at what role?".
 *
 * Enterprise tables also enforce access through RLS, but server-side code uses
 * the service-role client and therefore still needs this chokepoint. Every
 * workspace-scoped page, action, and API path must resolve membership here.
 *
 * Plain module (NOT 'use server') so both server actions and API route handlers
 * can import it, mirroring lib/access/folder-access.ts. Always takes an admin
 * Supabase client from the caller.
 */

import type { createAdminClient } from '@/lib/supabase/admin'
import type { User } from '@supabase/supabase-js'
import type { WorkspaceRole } from '@/lib/workspace-types'

type AdminClient = ReturnType<typeof createAdminClient>

/** Rank roles so we can take the "highest" a user holds. */
const ROLE_RANK: Record<WorkspaceRole, number> = {
  member: 1,
  admin: 2,
  owner: 3,
}

function higherRole(
  a: WorkspaceRole | null,
  b: WorkspaceRole | null,
): WorkspaceRole | null {
  if (!a) return b
  if (!b) return a
  return ROLE_RANK[a] >= ROLE_RANK[b] ? a : b
}

/** Lowercased domain part of an email, or null. */
function emailDomain(email?: string | null): string | null {
  if (!email) return null
  const at = email.lastIndexOf('@')
  return at >= 0 ? email.slice(at + 1).toLowerCase() : null
}

/**
 * The highest role a user holds in a workspace: the best explicit
 * `workspace_members` grant (matched by user_id, then email) OR an implicit
 * `member` grant from a **verified** `workspace_domains` match on their email
 * domain. Returns null if the user has no membership.
 */
export async function workspaceRoleForUser(
  admin: AdminClient,
  opts: {
    userId?: string | null
    email?: string | null
    workspaceId: string
    ssoProviderId?: string | null
    /** User-scoped API keys remain valid after SSO enforcement. */
    allowServiceCredential?: boolean
  },
): Promise<WorkspaceRole | null> {
  const { userId, email, workspaceId } = opts
  if (!userId && !email) return null

  const { data: workspace } = await admin
    .from('workspaces')
    .select('owner_id, status, require_sso, sso_status, sso_provider_id')
    .eq('id', workspaceId)
    .maybeSingle()
  if (!workspace || workspace.status === 'suspended') return null
  if (
    workspace.require_sso &&
    workspace.sso_status === 'active' &&
    userId !== workspace.owner_id &&
    !opts.allowServiceCredential &&
    (!opts.ssoProviderId || opts.ssoProviderId !== workspace.sso_provider_id)
  ) {
    return null
  }

  let best: WorkspaceRole | null = null

  // Explicit membership (user_id match, then email match).
  if (userId) {
    const { data } = await admin
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId)
      .neq('status', 'suspended')
    for (const row of data ?? []) best = higherRole(best, row.role as WorkspaceRole)
  }

  if (email) {
    const { data } = await admin
      .from('workspace_members')
      .select('role')
      .eq('workspace_id', workspaceId)
      .eq('email', email.toLowerCase())
      .is('user_id', null)
      .neq('status', 'suspended')
    for (const row of data ?? []) best = higherRole(best, row.role as WorkspaceRole)
  }

  // Implicit membership via a verified domain (grants 'member').
  const domain = emailDomain(email)
  if (domain) {
    const { data } = await admin
      .from('workspace_domains')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('domain', domain)
      .eq('auto_join', true)
      .not('verified_at', 'is', null)
      .maybeSingle()
    if (data) best = higherRole(best, 'member')
  }

  return best
}

/** True when the user is any kind of member of the workspace. */
export async function isWorkspaceMember(
  admin: AdminClient,
  workspaceId: string,
  viewer: { userId?: string | null; email?: string | null },
): Promise<boolean> {
  return (await workspaceRoleForUser(admin, { ...viewer, workspaceId })) !== null
}

export interface EffectiveWorkspaceAccess {
  canView: boolean
  canEdit: boolean
  workspaceRole: WorkspaceRole | null
}

/**
 * Resolve a user's effective access to a document THROUGH ITS WORKSPACE only
 * (doc-level ownership / collaborators / folder cascade are checked by the
 * existing callers — this is the additive layer they OR in).
 *
 * Any member can view a workspace doc; edit is granted to admin/owner (the
 * doc's own creator still edits via the existing owner check). A per-workspace
 * "members can edit" toggle is a later enhancement.
 */
export async function effectiveWorkspaceAccessForDoc(
  admin: AdminClient,
  doc: { workspace_id?: string | null },
  viewer: {
    userId?: string | null
    email?: string | null
    ssoProviderId?: string | null
    allowServiceCredential?: boolean
  },
): Promise<EffectiveWorkspaceAccess> {
  if (!doc.workspace_id) {
    return { canView: false, canEdit: false, workspaceRole: null }
  }
  const role = await workspaceRoleForUser(admin, {
    userId: viewer.userId,
    email: viewer.email,
    workspaceId: doc.workspace_id,
    ssoProviderId: viewer.ssoProviderId,
    allowServiceCredential: viewer.allowServiceCredential,
  })
  if (!role) return { canView: false, canEdit: false, workspaceRole: null }
  return {
    canView: true,
    canEdit: role === 'admin' || role === 'owner',
    workspaceRole: role,
  }
}

/** Validate a client-supplied workspace_id before creating a document. */
export async function assertWorkspaceDocumentTarget(
  admin: AdminClient,
  workspaceId: string | null | undefined,
  user: User | null,
): Promise<void> {
  if (!workspaceId) return
  if (!user) throw new Error('Sign in to create a workspace document')
  const rawProviderId = user.app_metadata?.sso_provider_id
  const role = await workspaceRoleForUser(admin, {
    userId: user.id,
    email: user.email,
    workspaceId,
    ssoProviderId: typeof rawProviderId === 'string' ? rawProviderId : null,
  })
  if (!role) throw new Error('You do not have access to this workspace')
}

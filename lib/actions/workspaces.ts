'use server'

import { randomUUID } from 'crypto'
import { resolveTxt } from 'dns/promises'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import { isAdmin } from '@/lib/auth/admin'
import { getUserPlan } from '@/lib/billing-ops'
import { workspaceRoleForUser } from '@/lib/access/workspace-access'
import { retrieve } from '@/lib/search/retrieve'
import type {
  Workspace,
  WorkspaceMember,
  WorkspaceDomain,
  WorkspaceRole,
  WorkspaceTier,
  WorkspaceAuditEvent,
  WorkspaceExternalShare,
  WorkspaceSettingsData,
  ExternalSharingPolicy,
  PublicLinkPolicy,
  WorkspaceSsoStatus,
  WorkspaceSearchStatus,
  WorkspaceAskEntry,
  WorkspaceAskSource,
} from '@/lib/workspace-types'
import type { Document } from '@/lib/types'

/**
 * Server actions for Workspaces (org-scoped shared docs; scripts/sql/workspaces.sql).
 *
 * Authorization follows the app-wide pattern: RLS is off, so each action
 * resolves the caller (getCachedUser) and checks workspace membership/role
 * explicitly via lib/access/workspace-access.ts. Creation is gated to the
 * Pro plan or an Enterprise agreement.
 */

const WORKSPACE_COLUMNS =
  'id, name, slug, owner_id, subscription_tier, status, external_sharing_policy, public_link_policy, link_editing_allowed, domain_auto_join_enabled, default_member_role, require_sso, sso_status, sso_domain, sso_provider_id, onboarding_completed_at, created_at, updated_at'
const MEMBER_COLUMNS =
  'id, workspace_id, email, user_id, role, invited_by, status, joined_at, suspended_at, created_at'
const DOMAIN_COLUMNS =
  'id, workspace_id, domain, verify_token, verified_at, auto_join, created_at'
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DOMAIN_REGEX =
  /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/
const PERSONAL_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'yahoo.com',
  'proton.me',
  'protonmail.com',
])

async function currentUser() {
  return getCachedUser()
}

async function recordAuditEvent(
  workspaceId: string,
  actorUserId: string | null,
  eventType: string,
  target?: { type?: string; id?: string; label?: string },
  metadata: Record<string, unknown> = {},
) {
  const admin = createAdminClient()
  const { error } = await admin.from('workspace_audit_events').insert({
    workspace_id: workspaceId,
    actor_user_id: actorUserId,
    event_type: eventType,
    target_type: target?.type ?? null,
    target_id: target?.id ?? null,
    target_label: target?.label ?? null,
    metadata,
  })
  if (error) console.error('[workspaces] audit event failed:', error.message)
}

function normalizedDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@/, '').replace(/\.$/, '')
}

function ssoProviderIdFor(user: Awaited<ReturnType<typeof currentUser>>): string | null {
  const value = user?.app_metadata?.sso_provider_id
  return typeof value === 'string' ? value : null
}

/** Slug from a name + short random suffix (workspaces.slug is unique). */
function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'workspace'
  return `${base}-${randomUUID().slice(0, 6)}`
}

/** Whether the user may create a workspace (Pro plan, or a super-admin). */
export async function canUseWorkspaces(): Promise<boolean> {
  const user = await currentUser()
  if (!user) return false
  if (isAdmin(user)) return true
  const admin = createAdminClient()
  const ent = await getUserPlan(admin, user.id)
  return ent.plan === 'pro'
}

/** Create a workspace owned by the caller (gated to the Pro plan). */
export async function createWorkspace(
  name: string,
  tier: WorkspaceTier = 'pro',
): Promise<Workspace> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  if (!(await canUseWorkspaces())) {
    throw new Error('Workspaces require the Pro plan')
  }
  const title = name.trim()
  if (!title) throw new Error('Workspace name is required')
  if (title.length > 80) throw new Error('Workspace name must be 80 characters or fewer')
  if (tier === 'enterprise' && !isAdmin(user)) {
    throw new Error('Enterprise workspaces are provisioned by HTML Docs')
  }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspaces')
    .insert({
      name: title,
      slug: slugify(title),
      owner_id: user.id,
      subscription_tier: tier,
      external_sharing_policy: tier === 'enterprise' ? 'admins_only' : 'allowed',
      public_link_policy: tier === 'enterprise' ? 'blocked' : 'allowed',
      link_editing_allowed: false,
      domain_auto_join_enabled: false,
    })
    .select(WORKSPACE_COLUMNS)
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to create workspace')

  // Seed the owner membership row (email match works before/after signup).
  await admin.from('workspace_members').insert({
    workspace_id: data.id,
    email: (user.email ?? '').toLowerCase(),
    user_id: user.id,
    role: 'owner',
    invited_by: user.id,
    status: 'active',
    joined_at: new Date().toISOString(),
  })

  await recordAuditEvent(data.id, user.id, 'workspace.created', {
    type: 'workspace',
    id: data.id,
    label: title,
  }, { subscription_tier: tier })
  revalidatePath('/documents')
  revalidatePath('/settings/workspaces')
  return data as Workspace
}

/** Workspaces the caller belongs to (owned + explicit + verified-domain). */
export async function listMyWorkspaces(): Promise<Workspace[]> {
  const user = await currentUser()
  if (!user) return []
  const admin = createAdminClient()
  const email = (user.email ?? '').toLowerCase()

  const ids = new Set<string>()

  const { data: byUser } = await admin
    .from('workspace_members')
    .select('workspace_id')
    .eq('user_id', user.id)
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

  if (ids.size === 0) return []
  const { data } = await admin
    .from('workspaces')
    .select(WORKSPACE_COLUMNS)
    .in('id', Array.from(ids))
    .neq('status', 'suspended')
    .order('created_at', { ascending: true })
  return (data ?? []) as Workspace[]
}

/** Resolve the caller's role in a workspace, or throw if they're not a member. */
async function requireMember(workspaceId: string): Promise<{
  userId: string
  email: string | null
  role: WorkspaceRole
}> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  const admin = createAdminClient()
  const role = await workspaceRoleForUser(admin, {
    userId: user.id,
    email: user.email,
    workspaceId,
    ssoProviderId: ssoProviderIdFor(user),
  })
  if (!role) throw new Error('Not a member of this workspace')
  return { userId: user.id, email: user.email ?? null, role }
}

async function requireManage(workspaceId: string) {
  const ctx = await requireMember(workspaceId)
  if (ctx.role !== 'admin' && ctx.role !== 'owner') {
    throw new Error('Requires workspace admin')
  }
  return ctx
}

/** Invite a member by email (admin/owner only). */
export async function addWorkspaceMember(
  workspaceId: string,
  email: string,
  role: Exclude<WorkspaceRole, 'owner'> = 'member',
): Promise<WorkspaceMember> {
  const ctx = await requireManage(workspaceId)
  const normalizedEmail = email.trim().toLowerCase()
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw new Error('Enter a valid work email address')
  }
  if (role === 'admin' && ctx.role !== 'owner') {
    throw new Error('Only the workspace owner can add an admin')
  }
  const admin = createAdminClient()
  const { data: account } = await admin
    .from('users')
    .select('id')
    .eq('email', normalizedEmail)
    .maybeSingle()

  let invitedUserId = account?.id ?? null
  if (!invitedUserId) {
    const requestHeaders = await headers()
    const origin =
      requestHeaders.get('origin') ||
      process.env.NEXT_PUBLIC_SHARE_BASE_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null)
    const invite = await admin.auth.admin.inviteUserByEmail(normalizedEmail, {
      ...(origin
        ? {
            redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(
              `/settings/workspaces`,
            )}`,
          }
        : {}),
      data: { workspace_id: workspaceId },
    })
    if (!invite.error) invitedUserId = invite.data.user?.id ?? null
    if (
      invite.error &&
      !/already|registered|exists/i.test(invite.error.message)
    ) {
      console.error('[workspaces] invite delivery failed:', invite.error.message)
    }
  }

  const now = new Date().toISOString()
  const { data, error } = await admin
    .from('workspace_members')
    .upsert(
      {
        workspace_id: workspaceId,
        email: normalizedEmail,
        user_id: invitedUserId,
        role,
        invited_by: ctx.userId,
        status: account ? 'active' : 'invited',
        joined_at: account ? now : null,
        suspended_at: null,
      },
      { onConflict: 'workspace_id,email' },
    )
    .select(MEMBER_COLUMNS)
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to add member')
  await recordAuditEvent(workspaceId, ctx.userId, 'member.invited', {
    type: 'member',
    id: data.id,
    label: normalizedEmail,
  }, { role, account_exists: !!account })
  revalidatePath('/settings/workspaces')
  return data as WorkspaceMember
}

/** List members of a workspace (members can see the roster). */
export async function listWorkspaceMembers(
  workspaceId: string,
): Promise<WorkspaceMember[]> {
  await requireMember(workspaceId)
  const admin = createAdminClient()
  const { data } = await admin
    .from('workspace_members')
    .select(MEMBER_COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true })
  return (data ?? []) as WorkspaceMember[]
}

/** Remove a member (admin/owner only). */
export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
): Promise<void> {
  const ctx = await requireManage(workspaceId)
  const admin = createAdminClient()
  const { data: member } = await admin
    .from('workspace_members')
    .select('id, email, user_id, role')
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (!member) throw new Error('Member not found')
  if (member.role === 'owner') throw new Error('The workspace owner cannot be removed')
  if (member.role === 'admin' && ctx.role !== 'owner') {
    throw new Error('Only the workspace owner can remove an admin')
  }
  const { error } = await admin
    .from('workspace_members')
    .delete()
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
  if (error) throw new Error('Failed to remove member')
  await recordAuditEvent(workspaceId, ctx.userId, 'member.removed', {
    type: 'member',
    id: member.id,
    label: member.email,
  }, { previous_role: member.role })
  revalidatePath('/settings/workspaces')
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberId: string,
  role: Exclude<WorkspaceRole, 'owner'>,
): Promise<WorkspaceMember> {
  const ctx = await requireManage(workspaceId)
  if (ctx.role !== 'owner') throw new Error('Only the workspace owner can change roles')
  if (role !== 'member' && role !== 'admin') throw new Error('Invalid role')
  const admin = createAdminClient()
  const { data: member } = await admin
    .from('workspace_members')
    .select('id, email, role')
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (!member) throw new Error('Member not found')
  if (member.role === 'owner') throw new Error('The owner role cannot be changed')
  const { data, error } = await admin
    .from('workspace_members')
    .update({ role })
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
    .select(MEMBER_COLUMNS)
    .single()
  if (error || !data) throw new Error('Failed to update role')
  await recordAuditEvent(workspaceId, ctx.userId, 'member.role_changed', {
    type: 'member',
    id: memberId,
    label: member.email,
  }, { previous_role: member.role, role })
  revalidatePath('/settings/workspaces')
  return data as WorkspaceMember
}

/** Register a domain for auto-join; starts unverified (admin/owner only). */
export async function addWorkspaceDomain(
  workspaceId: string,
  domain: string,
): Promise<WorkspaceDomain> {
  const ctx = await requireManage(workspaceId)
  const normalized = normalizedDomain(domain)
  if (!DOMAIN_REGEX.test(normalized)) {
    throw new Error('Enter a valid company domain, such as acme.com')
  }
  if (PERSONAL_EMAIL_DOMAINS.has(normalized)) {
    throw new Error('Use a domain owned by your company')
  }
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspace_domains')
    .insert({
      workspace_id: workspaceId,
      domain: normalized,
      verify_token: `html-docs-verification=${randomUUID()}`,
      auto_join: false,
    })
    .select(DOMAIN_COLUMNS)
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to add domain')
  await recordAuditEvent(workspaceId, ctx.userId, 'domain.added', {
    type: 'domain',
    id: data.id,
    label: normalized,
  })
  revalidatePath('/settings/workspaces')
  return data as WorkspaceDomain
}

export async function listWorkspaceDomains(
  workspaceId: string,
): Promise<WorkspaceDomain[]> {
  await requireMember(workspaceId)
  const admin = createAdminClient()
  const { data } = await admin
    .from('workspace_domains')
    .select(DOMAIN_COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true })
  return (data ?? []) as WorkspaceDomain[]
}

export async function verifyWorkspaceDomain(
  workspaceId: string,
  domainId: string,
): Promise<WorkspaceDomain> {
  const ctx = await requireManage(workspaceId)
  const admin = createAdminClient()
  const { data: domain } = await admin
    .from('workspace_domains')
    .select(DOMAIN_COLUMNS)
    .eq('id', domainId)
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (!domain) throw new Error('Domain not found')
  if (!domain.verify_token) throw new Error('Domain verification token is missing')

  let records: string[][] = []
  try {
    records = await resolveTxt(`_html-docs.${domain.domain}`)
  } catch {
    throw new Error(
      `TXT record not found. Add the record at _html-docs.${domain.domain}, then try again.`,
    )
  }
  const verified = records.some((parts) => parts.join('') === domain.verify_token)
  if (!verified) {
    throw new Error('The TXT record is present but the verification value does not match')
  }

  const { data, error } = await admin
    .from('workspace_domains')
    .update({ verified_at: new Date().toISOString() })
    .eq('id', domainId)
    .eq('workspace_id', workspaceId)
    .select(DOMAIN_COLUMNS)
    .single()
  if (error || !data) throw new Error('Failed to verify domain')
  await recordAuditEvent(workspaceId, ctx.userId, 'domain.verified', {
    type: 'domain',
    id: domainId,
    label: domain.domain,
  })
  revalidatePath('/settings/workspaces')
  return data as WorkspaceDomain
}

export async function setWorkspaceDomainAutoJoin(
  workspaceId: string,
  domainId: string,
  enabled: boolean,
): Promise<WorkspaceDomain> {
  const ctx = await requireManage(workspaceId)
  const admin = createAdminClient()
  const { data: domain } = await admin
    .from('workspace_domains')
    .select('verified_at, domain')
    .eq('id', domainId)
    .eq('workspace_id', workspaceId)
    .maybeSingle()
  if (!domain) throw new Error('Domain not found')
  if (enabled && !domain.verified_at) {
    throw new Error('Verify the domain before enabling auto-join')
  }
  const { data, error } = await admin
    .from('workspace_domains')
    .update({ auto_join: enabled })
    .eq('id', domainId)
    .eq('workspace_id', workspaceId)
    .select(DOMAIN_COLUMNS)
    .single()
  if (error || !data) throw new Error('Failed to update auto-join')
  await admin
    .from('workspaces')
    .update({ domain_auto_join_enabled: enabled, updated_at: new Date().toISOString() })
    .eq('id', workspaceId)
  await recordAuditEvent(workspaceId, ctx.userId, 'domain.auto_join_changed', {
    type: 'domain',
    id: domainId,
    label: domain.domain,
  }, { enabled })
  revalidatePath('/settings/workspaces')
  return data as WorkspaceDomain
}

export async function updateWorkspacePolicies(
  workspaceId: string,
  input: {
    externalSharingPolicy: ExternalSharingPolicy
    publicLinkPolicy: PublicLinkPolicy
    linkEditingAllowed: boolean
  },
): Promise<Workspace> {
  const ctx = await requireManage(workspaceId)
  if (
    !['blocked', 'verified_domains', 'admins_only', 'allowed'].includes(
      input.externalSharingPolicy,
    )
  ) {
    throw new Error('Invalid external sharing policy')
  }
  if (!['blocked', 'admins_only', 'allowed'].includes(input.publicLinkPolicy)) {
    throw new Error('Invalid public link policy')
  }
  const admin = createAdminClient()
  const { data: previous } = await admin
    .from('workspaces')
    .select('external_sharing_policy, public_link_policy, link_editing_allowed')
    .eq('id', workspaceId)
    .single()
  const { data, error } = await admin
    .from('workspaces')
    .update({
      external_sharing_policy: input.externalSharingPolicy,
      public_link_policy: input.publicLinkPolicy,
      link_editing_allowed: input.linkEditingAllowed,
      updated_at: new Date().toISOString(),
    })
    .eq('id', workspaceId)
    .select(WORKSPACE_COLUMNS)
    .single()
  if (error || !data) throw new Error('Failed to update sharing policies')
  await recordAuditEvent(workspaceId, ctx.userId, 'policy.sharing_updated', {
    type: 'workspace',
    id: workspaceId,
    label: data.name,
  }, { previous, current: input })
  revalidatePath('/settings/workspaces')
  return data as Workspace
}

export async function saveWorkspaceSsoConfiguration(
  workspaceId: string,
  input: {
    domain: string
    providerId?: string | null
    status?: Extract<WorkspaceSsoStatus, 'configuring' | 'configured' | 'active'>
    requireSso?: boolean
  },
): Promise<Workspace> {
  const ctx = await requireManage(workspaceId)
  if (ctx.role !== 'owner') throw new Error('Only the workspace owner can configure SSO')
  const domain = normalizedDomain(input.domain)
  if (!DOMAIN_REGEX.test(domain)) throw new Error('Enter a valid SSO email domain')
  const providerId = input.providerId?.trim() || null
  const status = input.status ?? (providerId ? 'configured' : 'configuring')
  if (input.requireSso && status !== 'active') {
    throw new Error('Test and activate the SSO connection before requiring it')
  }
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspaces')
    .update({
      sso_domain: domain,
      sso_provider_id: providerId,
      sso_status: status,
      require_sso: Boolean(input.requireSso),
      updated_at: new Date().toISOString(),
    })
    .eq('id', workspaceId)
    .select(WORKSPACE_COLUMNS)
    .single()
  if (error || !data) throw new Error('Failed to save SSO configuration')
  await recordAuditEvent(workspaceId, ctx.userId, 'sso.configuration_updated', {
    type: 'workspace',
    id: workspaceId,
    label: data.name,
  }, { domain, status, require_sso: Boolean(input.requireSso) })
  revalidatePath('/settings/workspaces')
  return data as Workspace
}

/**
 * Add or remove a document from a workspace. Allowed for the doc's owner or a
 * workspace admin/owner. Setting workspaceId=null returns the doc to Personal.
 * (M2 will enqueue a reindex job here once the embeddings pipeline lands.)
 */
export async function setDocumentWorkspace(
  documentId: string,
  workspaceId: string | null,
): Promise<void> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  const admin = createAdminClient()

  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc) throw new Error('Document not found')

  const isDocOwner = doc.owner_id === user.id
  if (!isDocOwner) {
    // Non-owners may only place docs into a workspace they manage.
    if (!workspaceId) throw new Error('Not authorized')
    await requireManage(workspaceId)
  } else if (workspaceId) {
    // Owner must be a member of the target workspace.
    await requireMember(workspaceId)
  }

  await admin
    .from('documents')
    .update({ workspace_id: workspaceId })
    .eq('id', documentId)

  if (workspaceId) {
    await recordAuditEvent(workspaceId, user.id, 'document.added', {
      type: 'document',
      id: documentId,
    })
  }
  revalidatePath('/documents')
}

/** Resolve a workspace by slug for the caller (membership-gated). */
async function resolveWorkspaceBySlug(
  slug: string,
): Promise<{ workspace: Workspace; role: WorkspaceRole } | null> {
  const user = await currentUser()
  if (!user) return null
  const admin = createAdminClient()
  const { data: ws } = await admin
    .from('workspaces')
    .select(WORKSPACE_COLUMNS)
    .eq('slug', slug)
    .maybeSingle()
  if (!ws) return null
  const role = await workspaceRoleForUser(admin, {
    userId: user.id,
    email: user.email,
    workspaceId: ws.id,
    ssoProviderId: ssoProviderIdFor(user),
  })
  if (!role) return null
  return { workspace: ws as Workspace, role }
}

export async function getWorkspaceBySlug(
  slug: string,
): Promise<{ workspace: Workspace; role: WorkspaceRole } | null> {
  return resolveWorkspaceBySlug(slug)
}

/** Columns returned for list views — mirrors DOCUMENT_LIST_COLUMNS in documents.ts. */
const WORKSPACE_DOC_COLUMNS =
  'id, owner_id, title, visibility, share_token, created_at, updated_at, type, pdf_storage_path, is_blank, source_format, published_slug, published_at, share_can_edit, shared_to_articles, share_code, folder_id'

/**
 * Resolve and hydrate the workspace home with one membership check. The old
 * page called three public actions, repeating auth and role queries before it
 * could render the shell.
 */
export async function getWorkspacePageData(slug: string): Promise<{
  workspace: Workspace
  role: WorkspaceRole
  documents: Document[]
  members: WorkspaceMember[]
} | null> {
  const context = await resolveWorkspaceBySlug(slug)
  if (!context) return null

  const admin = createAdminClient()
  const [documentsResult, membersResult] = await Promise.all([
    admin
      .from('documents')
      .select(WORKSPACE_DOC_COLUMNS)
      .eq('workspace_id', context.workspace.id)
      .order('updated_at', { ascending: false })
      .limit(200),
    admin
      .from('workspace_members')
      .select(MEMBER_COLUMNS)
      .eq('workspace_id', context.workspace.id)
      .order('created_at', { ascending: true }),
  ])

  return {
    ...context,
    documents: (documentsResult.data ?? []) as Document[],
    members: (membersResult.data ?? []) as WorkspaceMember[],
  }
}

/** List documents in a workspace (membership-gated). Returns full Document shape. */
export async function listWorkspaceDocuments(
  workspaceId: string,
): Promise<Document[]> {
  await requireMember(workspaceId)
  const admin = createAdminClient()
  const { data } = await admin
    .from('documents')
    .select(WORKSPACE_DOC_COLUMNS)
    .eq('workspace_id', workspaceId)
    .order('updated_at', { ascending: false })
    .limit(200)
  return (data ?? []) as Document[]
}

/** User's own docs not in any workspace — for the "Add doc" picker. */
export async function listUserDocsNotInWorkspace(): Promise<
  { id: string; title: string; updated_at: string }[]
> {
  const user = await currentUser()
  if (!user) return []
  const admin = createAdminClient()
  const { data } = await admin
    .from('documents')
    .select('id, title, updated_at')
    .eq('owner_id', user.id)
    .is('workspace_id', null)
    .order('updated_at', { ascending: false })
    .limit(200)
  return (data ?? []).map((d) => ({
    id: d.id,
    title: d.title || 'Untitled',
    updated_at: d.updated_at,
  }))
}

/** Agentic hybrid search within a workspace for a signed-in member (UI path). */
export async function searchMyWorkspace(
  workspaceId: string,
  query: string,
): Promise<
  { documentId: string; title: string; url: string; snippet: string; score: number }[]
> {
  await requireMember(workspaceId)
  return retrieve({ kind: 'workspace-org', workspaceId }, query, 12)
}

/** Search every root document owned by the signed-in account. */
export async function searchMyDocuments(
  query: string,
): Promise<
  { documentId: string; title: string; url: string; snippet: string; score: number }[]
> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  return retrieve({ kind: 'workspace', ownerId: user.id }, query, 12)
}

/** Search-index readiness for the primary personal-documents dashboard. */
export async function getPersonalSearchStatus(): Promise<WorkspaceSearchStatus> {
  const user = await currentUser()
  if (!user) {
    return {
      documentCount: 0,
      indexedDocumentCount: 0,
      pendingDocumentCount: 0,
      failedDocumentCount: 0,
      lastIndexedAt: null,
      isReady: true,
      isStale: false,
    }
  }
  const admin = createAdminClient()
  const { data: rows, error } = await admin.rpc('owner_search_status', {
    p_owner_id: user.id,
  })
  if (!error && Array.isArray(rows) && rows[0]) {
    const row = rows[0] as {
      document_count: number | string | null
      indexed_document_count: number | string | null
      pending_document_count: number | string | null
      failed_document_count: number | string | null
      last_indexed_at: string | null
    }
    const total = Number(row.document_count ?? 0)
    const indexed = Number(row.indexed_document_count ?? 0)
    const pending = Number(row.pending_document_count ?? 0)
    const failed = Number(row.failed_document_count ?? 0)
    return {
      documentCount: total,
      indexedDocumentCount: indexed,
      pendingDocumentCount: pending,
      failedDocumentCount: failed,
      lastIndexedAt: row.last_indexed_at,
      isReady: total === 0 || indexed >= total,
      isStale: pending > 0 || failed > 0 || indexed < total,
    }
  }

  // Compatibility fallback while the aggregate RPC rolls out.
  const { data: documents, count } = await admin
    .from('documents')
    .select('id', { count: 'exact' })
    .eq('owner_id', user.id)
    .is('parent_document_id', null)
    .limit(200)
  const documentIds = (documents ?? []).map((document) => document.id)
  const { data: chunks } = documentIds.length
    ? await admin
        .from('document_chunks')
        .select('document_id, updated_at')
        .in('document_id', documentIds)
        .order('updated_at', { ascending: false })
    : { data: [] as { document_id: string; updated_at: string }[] }
  const indexed = new Set((chunks ?? []).map((row) => row.document_id)).size
  const total = count ?? documentIds.length
  return {
    documentCount: total,
    indexedDocumentCount: indexed,
    pendingDocumentCount: 0,
    failedDocumentCount: 0,
    lastIndexedAt: chunks?.[0]?.updated_at ?? null,
    isReady: total === 0 || indexed >= total,
    isStale: indexed < total,
  }
}

/** Saved personal-library questions for the signed-in user. */
export async function listPersonalAskHistory(
  limit = 8,
): Promise<WorkspaceAskEntry[]> {
  const user = await currentUser()
  if (!user) return []
  const { data, error } = await createAdminClient()
    .from('workspace_ask_queries')
    .select('id, question, answer, sources, answer_mode, feedback, created_at')
    .eq('user_id', user.id)
    .is('workspace_id', null)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 20))
  if (error) return []
  return (data ?? []).map((row) => ({
    id: row.id,
    question: row.question,
    answer: row.answer,
    sources: Array.isArray(row.sources)
      ? (row.sources as WorkspaceAskSource[])
      : [],
    mode: row.answer_mode === 'extractive' ? 'extractive' : 'generated',
    feedback:
      row.feedback === 'helpful' || row.feedback === 'not_helpful'
        ? row.feedback
        : null,
    createdAt: row.created_at,
  }))
}

export async function setPersonalAskFeedback(
  queryId: string,
  feedback: 'helpful' | 'not_helpful',
): Promise<void> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  const { error } = await createAdminClient()
    .from('workspace_ask_queries')
    .update({ feedback, feedback_at: new Date().toISOString() })
    .eq('id', queryId)
    .eq('user_id', user.id)
    .is('workspace_id', null)
  if (error) throw new Error('Could not save feedback')
}

/** Search-index readiness for the Workspace Ask surface. */
export async function getWorkspaceSearchStatus(
  workspaceId: string,
): Promise<WorkspaceSearchStatus> {
  await requireMember(workspaceId)
  const admin = createAdminClient()
  const { data: statusRows, error: statusError } = await admin.rpc(
    'workspace_search_status',
    { p_workspace_id: workspaceId },
  )

  if (!statusError && Array.isArray(statusRows) && statusRows[0]) {
    const row = statusRows[0] as {
      document_count: number | string | null
      indexed_document_count: number | string | null
      pending_document_count: number | string | null
      failed_document_count: number | string | null
      last_indexed_at: string | null
    }
    const total = Number(row.document_count ?? 0)
    const indexed = Number(row.indexed_document_count ?? 0)
    const pending = Number(row.pending_document_count ?? 0)
    const failed = Number(row.failed_document_count ?? 0)
    return {
      documentCount: total,
      indexedDocumentCount: indexed,
      pendingDocumentCount: pending,
      failedDocumentCount: failed,
      lastIndexedAt: row.last_indexed_at,
      isReady: total === 0 || indexed >= total,
      isStale: pending > 0 || failed > 0 || indexed < total,
    }
  }

  // Compatibility fallback while the aggregate RPC migration is rolling out.
  // The UI remains available; the RPC above is the exact path for large sets.
  const [{ count: documentCount }, { data: chunkRows }, { data: jobs }] =
    await Promise.all([
      admin
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('workspace_id', workspaceId)
        .is('parent_document_id', null),
      admin
        .from('document_chunks')
        .select('document_id, updated_at')
        .eq('workspace_id', workspaceId)
        .order('updated_at', { ascending: false }),
      admin
        .from('workspace_index_jobs')
        .select('document_id, state')
        .eq('workspace_id', workspaceId)
        .in('state', ['pending', 'error']),
    ])

  const indexedDocs = new Set((chunkRows ?? []).map((row) => row.document_id))
  const pendingDocs = new Set(
    (jobs ?? [])
      .filter((row) => row.state === 'pending')
      .map((row) => row.document_id),
  )
  const failedDocs = new Set(
    (jobs ?? [])
      .filter((row) => row.state === 'error')
      .map((row) => row.document_id),
  )
  const total = documentCount ?? 0
  const indexed = indexedDocs.size
  return {
    documentCount: total,
    indexedDocumentCount: indexed,
    pendingDocumentCount: pendingDocs.size,
    failedDocumentCount: failedDocs.size,
    lastIndexedAt: chunkRows?.[0]?.updated_at ?? null,
    isReady: total === 0 || indexed >= total,
    isStale: pendingDocs.size > 0 || failedDocs.size > 0 || indexed < total,
  }
}

/** Saved questions for the signed-in member, newest first. */
export async function listWorkspaceAskHistory(
  workspaceId: string,
  limit = 8,
): Promise<WorkspaceAskEntry[]> {
  const ctx = await requireMember(workspaceId)
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspace_ask_queries')
    .select('id, question, answer, sources, answer_mode, feedback, created_at')
    .eq('workspace_id', workspaceId)
    .eq('user_id', ctx.userId)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 20))
  if (error) {
    console.error('[workspace-ask] history unavailable:', error.message)
    return []
  }
  return (data ?? []).map((row) => ({
    id: row.id,
    question: row.question,
    answer: row.answer,
    sources: Array.isArray(row.sources)
      ? (row.sources as WorkspaceAskSource[])
      : [],
    mode: row.answer_mode === 'extractive' ? 'extractive' : 'generated',
    feedback:
      row.feedback === 'helpful' || row.feedback === 'not_helpful'
        ? row.feedback
        : null,
    createdAt: row.created_at,
  }))
}

export async function setWorkspaceAskFeedback(
  workspaceId: string,
  queryId: string,
  feedback: 'helpful' | 'not_helpful',
): Promise<void> {
  const ctx = await requireMember(workspaceId)
  const admin = createAdminClient()
  const { error } = await admin
    .from('workspace_ask_queries')
    .update({ feedback, feedback_at: new Date().toISOString() })
    .eq('id', queryId)
    .eq('workspace_id', workspaceId)
    .eq('user_id', ctx.userId)
  if (error) throw new Error('Could not save feedback')
}

export async function listWorkspaceAuditEvents(
  workspaceId: string,
  limit = 50,
): Promise<WorkspaceAuditEvent[]> {
  const ctx = await requireMember(workspaceId)
  if (ctx.role === 'member') throw new Error('Requires workspace admin')
  const admin = createAdminClient()
  const { data } = await admin
    .from('workspace_audit_events')
    .select(
      'id, workspace_id, actor_user_id, event_type, target_type, target_id, target_label, metadata, created_at',
    )
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200))
  return (data ?? []) as WorkspaceAuditEvent[]
}

async function fetchWorkspaceExternalShares(
  admin: ReturnType<typeof createAdminClient>,
  workspaceId: string,
): Promise<WorkspaceExternalShare[]> {
  const [{ data: domains }, { data: docs }] = await Promise.all([
    admin
      .from('workspace_domains')
      .select('domain')
      .eq('workspace_id', workspaceId)
      .not('verified_at', 'is', null),
    admin
      .from('documents')
      .select('id, title, visibility, share_can_edit, created_at')
      .eq('workspace_id', workspaceId),
  ])
  const verifiedDomains = new Set((domains ?? []).map((row) => row.domain))
  const workspaceDocs = docs ?? []
  if (workspaceDocs.length === 0) return []

  const ids = workspaceDocs.map((doc) => doc.id)
  const { data: collaborators } = await admin
    .from('document_collaborators')
    .select('id, document_id, email, role, created_at')
    .in('document_id', ids)

  const titleById = new Map(workspaceDocs.map((doc) => [doc.id, doc.title || 'Untitled']))
  const rows: WorkspaceExternalShare[] = []
  for (const collab of collaborators ?? []) {
    const email = collab.email?.toLowerCase() ?? null
    const domain = email?.split('@')[1] ?? null
    if (domain && verifiedDomains.has(domain)) continue
    rows.push({
      id: collab.id,
      document_id: collab.document_id,
      document_title: titleById.get(collab.document_id) ?? 'Untitled',
      email,
      role: collab.role,
      kind: 'person',
      created_at: collab.created_at,
    })
  }
  for (const doc of workspaceDocs) {
    if (doc.visibility === 'private') continue
    rows.push({
      id: `link:${doc.id}`,
      document_id: doc.id,
      document_title: doc.title || 'Untitled',
      email: null,
      role: doc.share_can_edit ? 'editor' : 'viewer',
      kind: 'link',
      created_at: doc.created_at,
    })
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at))
}

export async function listWorkspaceExternalShares(
  workspaceId: string,
): Promise<WorkspaceExternalShare[]> {
  const ctx = await requireMember(workspaceId)
  if (ctx.role === 'member') throw new Error('Requires workspace admin')
  return fetchWorkspaceExternalShares(createAdminClient(), workspaceId)
}

/** Load the whole administration surface with one client/server round trip. */
export async function getWorkspaceSettingsData(
  workspaceId: string,
): Promise<WorkspaceSettingsData> {
  const ctx = await requireMember(workspaceId)
  if (ctx.role === 'member') throw new Error('Requires workspace admin')

  const admin = createAdminClient()
  const [membersResult, domainsResult, auditResult, externalShares] =
    await Promise.all([
      admin
        .from('workspace_members')
        .select(MEMBER_COLUMNS)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true }),
      admin
        .from('workspace_domains')
        .select(DOMAIN_COLUMNS)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: true }),
      admin
        .from('workspace_audit_events')
        .select(
          'id, workspace_id, actor_user_id, event_type, target_type, target_id, target_label, metadata, created_at',
        )
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(50),
      fetchWorkspaceExternalShares(admin, workspaceId),
    ])

  return {
    members: (membersResult.data ?? []) as WorkspaceMember[],
    domains: (domainsResult.data ?? []) as WorkspaceDomain[],
    audit: (auditResult.data ?? []) as WorkspaceAuditEvent[],
    externalShares,
  }
}

export async function completeWorkspaceOnboarding(
  workspaceId: string,
): Promise<void> {
  const ctx = await requireManage(workspaceId)
  const admin = createAdminClient()
  await admin
    .from('workspaces')
    .update({
      onboarding_completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', workspaceId)
  await recordAuditEvent(workspaceId, ctx.userId, 'workspace.onboarding_completed', {
    type: 'workspace',
    id: workspaceId,
  })
  revalidatePath('/settings/workspaces')
}

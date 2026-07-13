'use server'

import { randomUUID } from 'crypto'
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
} from '@/lib/workspace-types'
import type { Document } from '@/lib/types'

/**
 * Server actions for Workspaces (org-scoped shared docs; scripts/sql/workspaces.sql).
 *
 * Authorization follows the app-wide pattern: RLS is off, so each action
 * resolves the caller (getCachedUser) and checks workspace membership/role
 * explicitly via lib/access/workspace-access.ts. Creation is gated to the
 * Business plan (org billing is a later phase).
 */

const WORKSPACE_COLUMNS = 'id, name, slug, owner_id, created_at, updated_at'

async function currentUser() {
  return getCachedUser()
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

/** Whether the user may create a workspace (Business plan, or a super-admin). */
export async function canUseWorkspaces(): Promise<boolean> {
  const user = await currentUser()
  if (!user) return false
  if (isAdmin(user)) return true
  const admin = createAdminClient()
  const ent = await getUserPlan(admin, user.id)
  return ent.plan === 'business'
}

/** Create a workspace owned by the caller (gated to the Business plan). */
export async function createWorkspace(name: string): Promise<Workspace> {
  const user = await currentUser()
  if (!user) throw new Error('Not signed in')
  if (!(await canUseWorkspaces())) {
    throw new Error('Workspaces require the Business plan')
  }
  const title = name.trim()
  if (!title) throw new Error('Workspace name is required')

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspaces')
    .insert({ name: title, slug: slugify(title), owner_id: user.id })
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
  })

  revalidatePath('/documents')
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
  for (const r of byUser ?? []) ids.add(r.workspace_id)

  if (email) {
    const { data: byEmail } = await admin
      .from('workspace_members')
      .select('workspace_id')
      .eq('email', email)
    for (const r of byEmail ?? []) ids.add(r.workspace_id)

    const domain = email.slice(email.lastIndexOf('@') + 1)
    if (domain) {
      const { data: byDomain } = await admin
        .from('workspace_domains')
        .select('workspace_id')
        .eq('domain', domain)
        .not('verified_at', 'is', null)
      for (const r of byDomain ?? []) ids.add(r.workspace_id)
    }
  }

  if (ids.size === 0) return []
  const { data } = await admin
    .from('workspaces')
    .select(WORKSPACE_COLUMNS)
    .in('id', Array.from(ids))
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
  role: WorkspaceRole = 'member',
): Promise<WorkspaceMember> {
  const ctx = await requireManage(workspaceId)
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspace_members')
    .upsert(
      {
        workspace_id: workspaceId,
        email: email.trim().toLowerCase(),
        role,
        invited_by: ctx.userId,
      },
      { onConflict: 'workspace_id,email' },
    )
    .select('id, workspace_id, email, user_id, role, invited_by, created_at')
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to add member')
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
    .select('id, workspace_id, email, user_id, role, invited_by, created_at')
    .eq('workspace_id', workspaceId)
    .order('created_at', { ascending: true })
  return (data ?? []) as WorkspaceMember[]
}

/** Remove a member (admin/owner only). */
export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
): Promise<void> {
  await requireManage(workspaceId)
  const admin = createAdminClient()
  await admin
    .from('workspace_members')
    .delete()
    .eq('id', memberId)
    .eq('workspace_id', workspaceId)
}

/** Register a domain for auto-join; starts unverified (admin/owner only). */
export async function addWorkspaceDomain(
  workspaceId: string,
  domain: string,
): Promise<WorkspaceDomain> {
  await requireManage(workspaceId)
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('workspace_domains')
    .insert({
      workspace_id: workspaceId,
      domain: domain.trim().toLowerCase(),
      verify_token: `htmldocs-verify-${randomUUID().slice(0, 12)}`,
    })
    .select('id, workspace_id, domain, verify_token, verified_at, created_at')
    .single()
  if (error || !data) throw new Error(error?.message || 'Failed to add domain')
  return data as WorkspaceDomain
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

  revalidatePath('/documents')
}

/** Resolve a workspace by slug for the caller (membership-gated). */
export async function getWorkspaceBySlug(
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
  })
  if (!role) return null
  return { workspace: ws as Workspace, role }
}

/** Columns returned for list views — mirrors DOCUMENT_LIST_COLUMNS in documents.ts. */
const WORKSPACE_DOC_COLUMNS =
  'id, owner_id, title, visibility, share_token, created_at, updated_at, type, pdf_storage_path, is_blank, published_slug, published_at, share_can_edit, shared_to_articles, share_code, folder_id'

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

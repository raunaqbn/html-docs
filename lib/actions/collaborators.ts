'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

interface CollaboratorRow {
  id: string
  email: string
  role: 'viewer' | 'commenter' | 'editor'
  user_id: string | null
}

/**
 * Verify the caller owns the given document. Returns the authenticated
 * user or throws.
 */
async function requireDocOwner(documentId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .single()

  if (!doc || doc.owner_id !== user.id) {
    throw new Error('Not the document owner')
  }

  return user
}

/**
 * List collaborators for a document. Caller must be doc owner.
 */
export async function getCollaborators(
  documentId: string,
): Promise<CollaboratorRow[]> {
  await requireDocOwner(documentId)

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('document_collaborators')
    .select('id, email, role, user_id')
    .eq('document_id', documentId)

  if (error) {
    console.error('[collaborators] getCollaborators error:', error)
    return []
  }

  return (data ?? []) as CollaboratorRow[]
}

/**
 * Add a collaborator by email. Caller must be doc owner.
 * Returns `{ ok: true, collaborator }` or `{ ok: false, error }`.
 */
export async function addCollaborator(
  documentId: string,
  rawEmail: string,
  role: 'viewer' | 'commenter' | 'editor',
): Promise<
  | { ok: true; collaborator: CollaboratorRow }
  | { ok: false; error: string }
> {
  const user = await requireDocOwner(documentId)

  const email = rawEmail.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' }
  }
  if (email === user.email?.toLowerCase()) {
    return { ok: false, error: "That's you — owners already have full access." }
  }

  const admin = createAdminClient()

  // Link to an existing account up front: every access check in the app
  // (versions, tabs, beautify, /d/[id]…) matches on user_id, so an
  // email-only row grants nothing until it's linked. Invitees without an
  // account get linked by the auth-callback linker on first login.
  const { data: account } = await admin
    .from('users')
    .select('id')
    .eq('email', email)
    .maybeSingle()

  // Duplicate check by email OR resolved account id.
  const orFilter = account
    ? `email.eq.${email},user_id.eq.${account.id}`
    : `email.eq.${email}`
  const { data: existing } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .or(orFilter)
    .limit(1)
    .maybeSingle()

  if (existing) {
    return { ok: false, error: 'This email is already a collaborator.' }
  }

  const { data, error } = await admin
    .from('document_collaborators')
    .insert({
      document_id: documentId,
      email,
      user_id: account?.id ?? null,
      role,
      invited_by: user.id,
    })
    .select('id, email, role, user_id')
    .single()

  if (error) {
    console.error('[collaborators] addCollaborator error:', error)
    return { ok: false, error: 'Failed to add collaborator.' }
  }

  return { ok: true, collaborator: data as CollaboratorRow }
}

export interface KnownPerson {
  email: string
  display_name: string | null
  /** True when the email belongs to a registered account. */
  has_account: boolean
}

/**
 * People the caller has shared with before — across their documents AND
 * folders — for the share dialog's suggestions. Deliberately scoped to
 * the caller's own sharing history (never a global user directory).
 */
export async function getKnownPeople(): Promise<KnownPerson[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()

  const [docCollabs, folderCollabs] = await Promise.all([
    admin
      .from('document_collaborators')
      .select('email, user_id, created_at, documents!inner(owner_id)')
      .eq('documents.owner_id', user.id)
      .not('email', 'is', null)
      .order('created_at', { ascending: false })
      .limit(200),
    admin
      .from('folder_collaborators')
      .select('email, user_id, created_at, folders!inner(owner_id)')
      .eq('folders.owner_id', user.id)
      .not('email', 'is', null)
      .order('created_at', { ascending: false })
      .limit(200),
  ])

  type Row = { email: string | null; user_id: string | null; created_at: string }
  const seen = new Map<string, { user_id: string | null }>()
  for (const row of [
    ...((docCollabs.data ?? []) as unknown as Row[]),
    ...((folderCollabs.data ?? []) as unknown as Row[]),
  ]) {
    const email = row.email?.trim().toLowerCase()
    if (!email || email === user.email?.toLowerCase()) continue
    if (!seen.has(email)) seen.set(email, { user_id: row.user_id })
  }
  if (seen.size === 0) return []

  // Display names for linked accounts, in one query.
  const userIds = [...seen.values()]
    .map((v) => v.user_id)
    .filter(Boolean) as string[]
  const names = new Map<string, string>()
  if (userIds.length > 0) {
    const { data: users } = await admin
      .from('users')
      .select('id, display_name')
      .in('id', userIds)
    for (const u of (users ?? []) as Array<{ id: string; display_name: string | null }>) {
      if (u.display_name) names.set(u.id, u.display_name)
    }
  }

  return [...seen.entries()].slice(0, 30).map(([email, v]) => ({
    email,
    display_name: v.user_id ? (names.get(v.user_id) ?? null) : null,
    has_account: !!v.user_id,
  }))
}

/**
 * Remove a collaborator. Caller must be doc owner.
 */
export async function removeCollaborator(
  documentId: string,
  collaboratorId: string,
): Promise<{ ok: boolean; error?: string }> {
  await requireDocOwner(documentId)

  const admin = createAdminClient()
  const { error } = await admin
    .from('document_collaborators')
    .delete()
    .eq('id', collaboratorId)
    .eq('document_id', documentId)

  if (error) {
    console.error('[collaborators] removeCollaborator error:', error)
    return { ok: false, error: 'Failed to remove collaborator.' }
  }

  return { ok: true }
}

/**
 * Update a collaborator's role. Caller must be doc owner.
 */
export async function updateCollaboratorRole(
  documentId: string,
  collaboratorId: string,
  role: 'viewer' | 'commenter' | 'editor',
): Promise<{ ok: boolean; error?: string }> {
  await requireDocOwner(documentId)

  const admin = createAdminClient()
  const { error } = await admin
    .from('document_collaborators')
    .update({ role })
    .eq('id', collaboratorId)
    .eq('document_id', documentId)

  if (error) {
    console.error('[collaborators] updateCollaboratorRole error:', error)
    return { ok: false, error: 'Failed to update role.' }
  }

  return { ok: true }
}

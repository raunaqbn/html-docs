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
  email: string,
  role: 'viewer' | 'commenter' | 'editor',
): Promise<
  | { ok: true; collaborator: CollaboratorRow }
  | { ok: false; error: string }
> {
  const user = await requireDocOwner(documentId)

  const admin = createAdminClient()

  // Check for existing
  const { data: existing } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .eq('email', email)
    .maybeSingle()

  if (existing) {
    return { ok: false, error: 'This email is already a collaborator.' }
  }

  const { data, error } = await admin
    .from('document_collaborators')
    .insert({
      document_id: documentId,
      email,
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

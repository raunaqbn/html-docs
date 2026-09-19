'use server'

import { syncSharedDocuments } from '@/lib/supabase/sync-shared-documents'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { AccessRequest, Notification } from '@/lib/types'

// ── Access Requests ──────────────────────────────────────────────────

/**
 * Request access to a document. Creates a pending request and
 * notifies the document owner.
 */
export async function requestDocumentAccess(
  documentId: string,
  message?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to request access.' }

  const admin = createAdminClient()

  // Check the doc exists and get the owner
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id, title')
    .eq('id', documentId)
    .single()
  if (!doc) return { ok: false, error: 'Document not found.' }

  // Already a collaborator?
  const { data: collab } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .or(`user_id.eq.${user.id}${user.email ? `,email.eq.${user.email}` : ''}`)
    .maybeSingle()
  if (collab) return { ok: false, error: 'You already have access.' }

  // Already have a pending request?
  const { data: existing } = await admin
    .from('access_requests')
    .select('id')
    .eq('document_id', documentId)
    .eq('requester_id', user.id)
    .eq('status', 'pending')
    .maybeSingle()
  if (existing) return { ok: false, error: 'You already have a pending request.' }

  // Get requester display name
  const { data: profile } = await admin
    .from('users')
    .select('display_name, email')
    .eq('id', user.id)
    .maybeSingle()
  const requesterName = profile?.display_name || user.email?.split('@')[0] || 'Someone'
  const requesterEmail = user.email || profile?.email || ''

  // Create the request
  const { error: insertError } = await admin.from('access_requests').insert({
    document_id: documentId,
    requester_id: user.id,
    requester_email: requesterEmail,
    requester_name: requesterName,
    message: message?.trim() || null,
  })
  if (insertError) {
    console.error('[access-requests] insert error:', insertError)
    return { ok: false, error: 'Could not submit request.' }
  }

  // Notify the document owner
  if (doc.owner_id) {
    await admin.from('notifications').insert({
      user_id: doc.owner_id,
      type: 'access_request',
      title: `${requesterName} requested access`,
      body: `${requesterName} (${requesterEmail}) wants access to "${doc.title || 'Untitled'}".${message ? ` Message: "${message.trim().slice(0, 200)}"` : ''}`,
      href: `/documents/${documentId}`,
      metadata: {
        document_id: documentId,
        requester_id: user.id,
        requester_email: requesterEmail,
      },
    })
  }

  return { ok: true }
}

/**
 * Get pending access requests for a document. Owner only.
 */
export async function getAccessRequests(
  documentId: string,
): Promise<AccessRequest[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('access_requests')
    .select('*')
    .eq('document_id', documentId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
  if (error) {
    console.error('[access-requests] get error:', error)
    return []
  }
  return (data ?? []) as AccessRequest[]
}

/**
 * Approve an access request. Adds the requester as a collaborator
 * with the specified role and notifies them.
 */
export async function approveAccessRequest(
  requestId: string,
  role: 'viewer' | 'editor' = 'viewer',
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()

  const { data: request } = await admin
    .from('access_requests')
    .select('*')
    .eq('id', requestId)
    .single()
  if (!request) return { ok: false, error: 'Request not found.' }

  // Verify caller owns the document
  const { data: doc } = await admin
    .from('documents')
    .select('owner_id, title')
    .eq('id', request.document_id)
    .single()
  if (!doc || doc.owner_id !== user.id) {
    return { ok: false, error: 'Only the document owner can approve requests.' }
  }

  // Add as collaborator — check for existing first to avoid
  // constraint errors if the table lacks a unique index.
  const { data: existingCollab } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', request.document_id)
    .eq('email', request.requester_email)
    .maybeSingle()

  if (existingCollab) {
    // Already a collaborator — just update role
    await admin
      .from('document_collaborators')
      .update({ role, user_id: request.requester_id })
      .eq('id', existingCollab.id)
  } else {
    const { error: collabError } = await admin
      .from('document_collaborators')
      .insert({
        document_id: request.document_id,
        user_id: request.requester_id,
        email: request.requester_email,
        role,
      })
    if (collabError) {
      console.error('[access-requests] collaborator insert error:', collabError)
      return { ok: false, error: 'Could not add collaborator.' }
    }
  }

  // Update request status
  await admin
    .from('access_requests')
    .update({
      status: 'approved',
      resolved_by: user.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', requestId)

  // Mark the owner's original access_request notification as resolved
  // so it doesn't show Approve/Deny buttons on next page load.
  // We match by user_id (owner) + type + metadata->document_id + metadata->requester_id.
  await admin
    .from('notifications')
    .update({ read: true, type: 'access_request_resolved' })
    .eq('user_id', user.id)
    .eq('type', 'access_request')
    .filter('metadata->>document_id', 'eq', request.document_id)
    .filter('metadata->>requester_id', 'eq', request.requester_id)

  // Notify the requester
  await admin.from('notifications').insert({
    user_id: request.requester_id,
    type: 'access_granted',
    title: 'Access granted',
    body: `You now have ${role} access to "${doc.title || 'Untitled'}".`,
    href: `/d/${request.document_id}`,
    metadata: { document_id: request.document_id, role },
  })

  return { ok: true }
}

/**
 * Deny an access request. Notifies the requester.
 */
export async function denyAccessRequest(
  requestId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()

  const { data: request } = await admin
    .from('access_requests')
    .select('*')
    .eq('id', requestId)
    .single()
  if (!request) return { ok: false, error: 'Request not found.' }

  const { data: doc } = await admin
    .from('documents')
    .select('owner_id, title')
    .eq('id', request.document_id)
    .single()
  if (!doc || doc.owner_id !== user.id) {
    return { ok: false, error: 'Only the document owner can deny requests.' }
  }

  await admin
    .from('access_requests')
    .update({
      status: 'denied',
      resolved_by: user.id,
      resolved_at: new Date().toISOString(),
    })
    .eq('id', requestId)

  // Mark the owner's original access_request notification as resolved
  await admin
    .from('notifications')
    .update({ read: true, type: 'access_request_resolved' })
    .eq('user_id', user.id)
    .eq('type', 'access_request')
    .filter('metadata->>document_id', 'eq', request.document_id)
    .filter('metadata->>requester_id', 'eq', request.requester_id)

  // Notify the requester
  await admin.from('notifications').insert({
    user_id: request.requester_id,
    type: 'access_denied',
    title: 'Access request denied',
    body: `Your request to access "${doc.title || 'Untitled'}" was not approved.`,
    href: null,
    metadata: { document_id: request.document_id },
  })

  return { ok: true }
}

// ── Notifications ──────────────────────────────────────────────────

/**
 * Get notifications for the current user.
 */
export async function getNotifications(
  limit = 20,
): Promise<Notification[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []
  await syncSharedDocuments()

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('notifications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) {
    console.error('[notifications] get error:', error)
    return []
  }
  return (data ?? []) as Notification[]
}

/**
 * Get the count of unread notifications.
 */
export async function getUnreadNotificationCount(): Promise<number> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return 0
  await syncSharedDocuments()

  const admin = createAdminClient()
  const { count, error } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('read', false)
  if (error) return 0
  return count ?? 0
}

/**
 * Mark notifications as read.
 */
export async function markNotificationsRead(
  notificationIds?: string[],
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return

  const admin = createAdminClient()
  if (notificationIds && notificationIds.length > 0) {
    await admin
      .from('notifications')
      .update({ read: true })
      .eq('user_id', user.id)
      .in('id', notificationIds)
  } else {
    // Mark all as read
    await admin
      .from('notifications')
      .update({ read: true })
      .eq('user_id', user.id)
      .eq('read', false)
  }
}

import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Materialize direct invitations in the recipient's library and inbox.
 * The collaborator UUID is also the notification UUID: retries/concurrent
 * requests cannot duplicate a delivery or reset its read status. A delivered
 * invitation is skipped, preserving an explicit "Remove from Shared with me".
 * Internal only — callers must derive the recipient from authentication or an
 * authorized collaborator write, never from an unauthenticated action input.
 */
export async function deliverSharedDocuments(admin: SupabaseClient, userId: string) {
  const pageSize = 200
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await admin
      .from('document_collaborators')
      .select('id, document_id, role, created_at, document:documents!inner(owner_id, title)')
      .eq('user_id', userId)
      .order('id')
      .range(offset, offset + pageSize - 1)
    if (error) throw error
    const rows = (data ?? []) as unknown as Array<{
      id: string
      document_id: string
      role: string
      created_at: string
      document: { owner_id: string; title: string | null }
    }>
    const candidates = rows.filter(row => row.document.owner_id !== userId)
    if (candidates.length) {
      const { data: delivered, error: lookupError } = await admin
        .from('notifications')
        .select('id')
        .eq('user_id', userId)
        .in('id', candidates.map(row => row.id))
      if (lookupError) throw lookupError
      const deliveredIds = new Set((delivered ?? []).map(row => row.id))
      const pending = candidates.filter(row => !deliveredIds.has(row.id))
      if (pending.length) {
        // Create the library entries first. If this fails, no delivery marker
        // is written, so the next read can safely retry the entire operation.
        const documents = new Map(pending.map(row => [row.document_id, {
          user_id: userId,
          document_id: row.document_id,
          access_method: 'link',
          last_opened_at: row.created_at,
        }]))
        const { error: libraryError } = await admin.from('shared_documents').upsert(
          [...documents.values()],
          { onConflict: 'user_id,document_id', ignoreDuplicates: true },
        )
        if (libraryError) throw libraryError
        const { error: notificationError } = await admin.from('notifications').upsert(
          pending.map(row => ({
            id: row.id,
            user_id: userId,
            type: 'document_shared',
            title: 'Document shared with you',
            body: `You have ${row.role} access to "${row.document.title || 'Untitled'}".`,
            href: `/d/${row.document_id}`,
            metadata: { document_id: row.document_id, collaborator_id: row.id, role: row.role },
            created_at: row.created_at,
          })),
          { onConflict: 'id', ignoreDuplicates: true },
        )
        if (notificationError) throw notificationError
      }
    }
    if (rows.length < pageSize) break
  }
}

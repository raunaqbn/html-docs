import type { createAdminClient } from '@/lib/supabase/admin'

type AdminClient = ReturnType<typeof createAdminClient>

export type StructuredEditorEventType =
  | 'editor_ready'
  | 'client_failure'
  | 'sync_failure'
  | 'projection_failure'
  | 'projection_lag'
  | 'compiler_failure'
  | 'proposal_conflict'
  | 'undo_failure'
  | 'lost_input'
  | 'publish_freshness'

export async function recordStructuredEditorEvent(
  admin: AdminClient,
  event: {
    documentId?: string | null
    userId?: string | null
    type: StructuredEditorEventType
    detail?: Record<string, unknown>
  },
): Promise<void> {
  const { error } = await admin.from('structured_editor_events').insert({
    document_id: event.documentId || null,
    user_id: event.userId || null,
    event_type: event.type,
    detail: event.detail || {},
  })
  if (error) {
    // Metrics must never make editing/publishing fail.
    console.warn('[structured] metric write failed:', error.message)
  }
}

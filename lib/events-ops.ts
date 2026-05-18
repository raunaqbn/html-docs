/**
 * Read access to the document activity log (`document_events`).
 *
 * A plain module — no auth — used by the activity-feed route and by the
 * webhook fan-out. The table is trigger-populated (see
 * scripts/sql/document_events.sql); nothing here writes to it.
 */

import type { createAdminClient } from '@/lib/supabase/admin'

type AdminClient = ReturnType<typeof createAdminClient>

export interface DocumentEvent {
  id: string
  document_id: string
  type: string
  actor_type: 'human' | 'agent' | null
  actor_name: string | null
  target_id: string | null
  summary: string | null
  payload: Record<string, unknown> | null
  created_at: string
}

const DEFAULT_LIMIT = 50
const MAX_LIMIT = 200

export interface ListEventsOptions {
  /** ISO timestamp — only events strictly after it. */
  since?: string
  /** Restrict to these event types. */
  types?: string[]
  /** Page size (default 50, max 200). */
  limit?: number
}

/** List a document's activity events, newest first. */
export async function listEventsAdmin(
  admin: AdminClient,
  documentId: string,
  opts: ListEventsOptions = {},
): Promise<DocumentEvent[]> {
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT)

  let query = admin
    .from('document_events')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (opts.since) query = query.gt('created_at', opts.since)
  if (opts.types && opts.types.length > 0) query = query.in('type', opts.types)

  const { data, error } = await query
  if (error || !data) {
    console.error('[events-ops] list error:', error)
    return []
  }
  return data as DocumentEvent[]
}

import type { createAdminClient } from '@/lib/supabase/admin'
import { decryptIntegrationSecret } from './crypto'
import { importMeetingDocument } from './meeting-import'

type AdminClient = ReturnType<typeof createAdminClient>
const GRANOLA_API = 'https://public-api.granola.ai/v1'

type GranolaTranscriptItem = {
  text?: string
  speaker?: { name?: string; source?: string; diarization_label?: string }
}

type GranolaNote = {
  id: string
  title?: string | null
  summary?: string | null
  transcript?: GranolaTranscriptItem[] | string | null
  created_at?: string
  updated_at?: string
  web_url?: string
  attendees?: Array<{ name?: string; email?: string }>
  calendar_event?: {
    scheduled_start_time?: string
    invitees?: Array<{ name?: string; email?: string }>
  }
  owner?: { name?: string; email?: string }
}

async function granolaFetch<T>(apiKey: string, path: string): Promise<T> {
  const response = await fetch(`${GRANOLA_API}${path}`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Granola API ${response.status}: ${detail.slice(0, 300)}`)
  }
  return (await response.json()) as T
}

export async function testGranolaKey(apiKey: string): Promise<void> {
  await granolaFetch(apiKey, '/notes?limit=1')
}

function transcriptText(transcript: GranolaNote['transcript']): string | null {
  if (!transcript) return null
  if (typeof transcript === 'string') return transcript
  return transcript
    .map((item) => {
      const speaker =
        item.speaker?.name ||
        item.speaker?.diarization_label ||
        item.speaker?.source ||
        'Speaker'
      return item.text ? `${speaker}: ${item.text}` : ''
    })
    .filter(Boolean)
    .join('\n\n')
}

async function importGranolaNote(
  admin: AdminClient,
  userId: string,
  apiKey: string,
  summary: GranolaNote,
) {
  const note = await granolaFetch<GranolaNote>(
    apiKey,
    `/notes/${encodeURIComponent(summary.id)}?include=transcript`,
  )
  return importMeetingDocument(admin, userId, {
    provider: 'granola',
    externalId: note.id,
    title: note.title || 'Granola meeting notes',
    occurredAt:
      note.calendar_event?.scheduled_start_time || note.created_at || null,
    sourceUrl: note.web_url || null,
    summaryMarkdown: note.summary || null,
    transcript: transcriptText(note.transcript),
    attendees: note.attendees || note.calendar_event?.invitees || [],
    metadata: {
      owner: note.owner || null,
      granola_updated_at: note.updated_at || null,
    },
  })
}

export interface GranolaSyncResult {
  scanned: number
  created: number
  updated: number
  unchanged: number
}

export async function syncGranolaConnection(
  admin: AdminClient,
  connection: {
    id: string
    user_id: string
    access_token_encrypted: string
    cursor?: string | null
    metadata?: Record<string, unknown> | null
  },
): Promise<GranolaSyncResult> {
  const apiKey = decryptIntegrationSecret(connection.access_token_encrypted)
  const previousSync =
    typeof connection.metadata?.last_successful_sync === 'string'
      ? connection.metadata.last_successful_sync
      : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const syncStartedAt = new Date().toISOString()
  const totals: GranolaSyncResult = { scanned: 0, created: 0, updated: 0, unchanged: 0 }
  const params = new URLSearchParams({ updated_after: previousSync, limit: '25' })
  if (connection.cursor) params.set('cursor', connection.cursor)
  const payload = await granolaFetch<{
    notes?: GranolaNote[]
    hasMore?: boolean
    cursor?: string | null
  }>(apiKey, `/notes?${params}`)
  const notes = payload.notes || []
  for (const note of notes) {
    totals.scanned += 1
    const imported = await importGranolaNote(admin, connection.user_id, apiKey, note)
    if (imported.created) totals.created += 1
    else if (imported.updated) totals.updated += 1
    else totals.unchanged += 1
    await new Promise((resolve) => setTimeout(resolve, 210))
  }

  const hasNextPage = Boolean(payload.hasMore && payload.cursor)
  await admin
    .from('integration_connections')
    .update({
      cursor: hasNextPage ? payload.cursor : null,
      metadata: {
        ...(connection.metadata || {}),
        ...(hasNextPage ? {} : { last_successful_sync: syncStartedAt }),
      },
      updated_at: new Date().toISOString(),
    })
    .eq('id', connection.id)
  return totals
}

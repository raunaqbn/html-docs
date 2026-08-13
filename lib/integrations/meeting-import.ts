import { createHash } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  createDocumentFromApi,
  replaceDocumentContent,
} from '@/lib/document-api-ops'
import { createVersionAdmin } from '@/lib/versions-api-ops'

type AdminClient = ReturnType<typeof createAdminClient>

export type MeetingProvider = 'granola' | 'zoom' | 'manual' | 'mcp'

export interface MeetingImportInput {
  provider: MeetingProvider
  externalId: string
  title: string
  occurredAt?: string | null
  sourceUrl?: string | null
  summaryMarkdown?: string | null
  transcript?: string | null
  attendees?: Array<{ name?: string; email?: string } | string>
  metadata?: Record<string, unknown>
}

export interface MeetingImportResult {
  documentId: string
  created: boolean
  updated: boolean
  unchanged: boolean
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function paragraphs(value: string): string {
  return value
    .trim()
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((part) => `<p>${escapeHtml(part).replaceAll('\n', '<br>')}</p>`)
    .join('\n')
}

function attendeeLabel(attendee: { name?: string; email?: string } | string): string {
  if (typeof attendee === 'string') return attendee
  if (attendee.name && attendee.email) return `${attendee.name} (${attendee.email})`
  return attendee.name || attendee.email || 'Unknown attendee'
}

function meetingHtml(input: Required<Pick<MeetingImportInput, 'title'>> & MeetingImportInput): string {
  const attendees = input.attendees || []
  const date = input.occurredAt
    ? new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(input.occurredAt))
    : null
  return `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{color-scheme:light}body{margin:0;background:#f5f5f0;color:#222;font:16px/1.6 ui-sans-serif,system-ui,sans-serif}.page{max-width:820px;margin:40px auto;padding:56px;background:#fff;border:1px solid #deded7;border-radius:18px;box-shadow:0 18px 60px #0000000d}h1{font-size:38px;line-height:1.15;margin:0 0 20px}h2{margin-top:42px;padding-top:20px;border-top:1px solid #e7e7df;font-size:20px}.meta{display:grid;gap:8px;color:#666}.badge{display:inline-block;padding:3px 9px;border-radius:999px;background:#edffd2;color:#365500;font-size:12px;font-weight:700;text-transform:uppercase}.transcript{white-space:pre-wrap;font-family:ui-monospace,SFMono-Regular,monospace;font-size:13px;background:#f7f7f4;border-radius:10px;padding:20px;max-height:none}.source{font-size:13px;color:#666}@media(max-width:700px){.page{margin:0;padding:28px;border:0;border-radius:0}h1{font-size:30px}}
</style></head><body><main class="page">
<span class="badge">${escapeHtml(input.provider)} meeting notes</span>
<h1>${escapeHtml(input.title)}</h1>
<div class="meta">${date ? `<div><strong>When:</strong> ${escapeHtml(date)}</div>` : ''}${attendees.length ? `<div><strong>Attendees:</strong> ${escapeHtml(attendees.map(attendeeLabel).join(', '))}</div>` : ''}</div>
${input.summaryMarkdown ? `<section><h2>Summary</h2>${paragraphs(input.summaryMarkdown)}</section>` : ''}
${input.transcript ? `<section><h2>Transcript</h2><div class="transcript">${escapeHtml(input.transcript)}</div></section>` : ''}
${input.sourceUrl ? `<p class="source">Source: <a href="${escapeHtml(input.sourceUrl)}" rel="noreferrer">${escapeHtml(input.sourceUrl)}</a></p>` : ''}
</main></body></html>`
}

function hashPayload(input: MeetingImportInput): string {
  const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonicalize)
    if (value && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, canonicalize(entry)]),
      )
    }
    return value
  }
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(input)))
    .digest('hex')
}

/** Create or update exactly one private document per provider/external ID. */
export async function importMeetingDocument(
  admin: AdminClient,
  userId: string,
  incoming: MeetingImportInput,
): Promise<MeetingImportResult> {
  const externalId = incoming.externalId.trim()
  const title = incoming.title.trim() || 'Meeting notes'
  if (!externalId) throw new Error('externalId is required.')

  const { data: existing } = await admin
    .from('document_sources')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', incoming.provider)
    .eq('external_id', externalId)
    .maybeSingle()

  // Webhook events often deliver summary and transcript independently. Merge
  // partial deliveries so the second event enriches rather than erases.
  const merged: MeetingImportInput = {
    provider: incoming.provider,
    externalId,
    title,
    occurredAt: incoming.occurredAt ?? existing?.occurred_at ?? null,
    sourceUrl: incoming.sourceUrl ?? existing?.source_url ?? null,
    summaryMarkdown:
      incoming.summaryMarkdown ?? existing?.summary_markdown ?? null,
    transcript: incoming.transcript ?? existing?.transcript ?? null,
    attendees:
      incoming.attendees ??
      ((existing?.metadata as Record<string, unknown> | null)?.attendees as MeetingImportInput['attendees']) ??
      [],
    metadata: {
      ...((existing?.metadata as Record<string, unknown> | null) || {}),
      ...(incoming.metadata || {}),
      attendees:
        incoming.attendees ??
        ((existing?.metadata as Record<string, unknown> | null)?.attendees as MeetingImportInput['attendees']) ??
        [],
    },
  }
  const payloadHash = hashPayload(merged)
  if (existing?.payload_hash === payloadHash) {
    return {
      documentId: existing.document_id,
      created: false,
      updated: false,
      unchanged: true,
    }
  }

  const html = meetingHtml(merged)
  let documentId: string
  let created = false
  if (existing) {
    documentId = existing.document_id
    await createVersionAdmin(admin, documentId, {
      name: `Before ${incoming.provider} sync`,
      author: { name: `${incoming.provider} sync`, userId, type: 'agent' },
      forceNew: true,
    })
    await replaceDocumentContent(admin, documentId, html, title)
  } else {
    const document = await createDocumentFromApi(admin, html, title, userId)
    documentId = document.id
    created = true
  }

  const now = new Date().toISOString()
  const sourceRow = {
    document_id: documentId,
    user_id: userId,
    provider: incoming.provider,
    external_id: externalId,
    source_url: merged.sourceUrl || null,
    occurred_at: merged.occurredAt || null,
    title,
    summary_markdown: merged.summaryMarkdown || null,
    transcript: merged.transcript || null,
    payload_hash: payloadHash,
    metadata: { ...(merged.metadata || {}), attendees: merged.attendees || [] },
    last_synced_at: now,
    updated_at: now,
  }
  const { error } = await admin.from('document_sources').upsert(sourceRow, {
    onConflict: 'user_id,provider,external_id',
  })
  if (error) {
    if (created) await admin.from('documents').delete().eq('id', documentId)
    throw error
  }

  return {
    documentId,
    created,
    updated: !created,
    unchanged: false,
  }
}

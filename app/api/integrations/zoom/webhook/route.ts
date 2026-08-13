import { createHash } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { importMeetingDocument } from '@/lib/integrations/meeting-import'
import {
  validZoomAccessToken,
  verifyZoomWebhook,
  zoomApi,
  zoomValidationResponse,
} from '@/lib/integrations/zoom'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type ZoomEvent = {
  event?: string
  event_ts?: number
  payload?: {
    account_id?: string
    plainToken?: string
    download_token?: string
    object?: Record<string, unknown>
  }
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function meetingExternalId(object: Record<string, unknown>): string | null {
  return (
    stringValue(object.meeting_uuid) ||
    stringValue(object.uuid) ||
    (typeof object.meeting_id === 'number' || typeof object.meeting_id === 'string'
      ? String(object.meeting_id)
      : null) ||
    (typeof object.id === 'number' || typeof object.id === 'string' ? String(object.id) : null)
  )
}

function vttToText(value: string): string {
  return value
    .replace(/^WEBVTT[^\n]*\n/i, '')
    .replace(/^\d+\s*$/gm, '')
    .replace(/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s+-->.*$/gm, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function downloadText(url: string, accessToken: string): Promise<string> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw new Error(`Zoom transcript download failed (${response.status}).`)
  return vttToText(await response.text())
}

export async function POST(req: NextRequest) {
  const raw = await req.text()
  let body: ZoomEvent
  try {
    body = JSON.parse(raw) as ZoomEvent
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 })
  }

  if (body.event === 'endpoint.url_validation') {
    const timestamp = req.headers.get('x-zm-request-timestamp') || ''
    const signature = req.headers.get('x-zm-signature') || ''
    if (!verifyZoomWebhook(raw, timestamp, signature)) {
      return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 })
    }
    const plainToken = body.payload?.plainToken
    if (!plainToken) return NextResponse.json({ error: 'Missing plainToken.' }, { status: 400 })
    return NextResponse.json(zoomValidationResponse(plainToken))
  }

  const timestamp = req.headers.get('x-zm-request-timestamp') || ''
  const signature = req.headers.get('x-zm-signature') || ''
  if (!verifyZoomWebhook(raw, timestamp, signature)) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 })
  }

  const admin = createAdminClient()
  const externalEventId = createHash('sha256').update(raw).digest('hex')
  const eventType = body.event || 'unknown'
  let { data: eventRow, error: eventInsertError } = await admin
    .from('integration_webhook_events')
    .insert({ provider: 'zoom', external_event_id: externalEventId, event_type: eventType })
    .select('id')
    .maybeSingle()
  if (eventInsertError?.code === '23505') {
    const { data: previous } = await admin
      .from('integration_webhook_events')
      .select('id, status')
      .eq('provider', 'zoom')
      .eq('external_event_id', externalEventId)
      .maybeSingle()
    if (previous?.status !== 'failed') {
      return NextResponse.json({ ok: true, duplicate: true })
    }
    eventRow = { id: previous.id }
    eventInsertError = null
    await admin
      .from('integration_webhook_events')
      .update({ status: 'received', error: null, processed_at: null })
      .eq('id', previous.id)
  }
  if (eventInsertError || !eventRow) {
    return NextResponse.json({ error: 'Unable to record event.' }, { status: 500 })
  }

  try {
    const accountId = body.payload?.account_id
    if (!accountId) throw new Error('Zoom account ID is missing.')

    if (eventType === 'app_deauthorized') {
      const { data: connections } = await admin
        .from('integration_connections')
        .select('user_id')
        .eq('provider', 'zoom')
        .eq('external_account_id', accountId)
      for (const connection of connections || []) {
        const { data: sources } = await admin
          .from('document_sources')
          .select('document_id')
          .eq('user_id', connection.user_id)
          .eq('provider', 'zoom')
        const documentIds = (sources || []).map((source) => source.document_id)
        if (documentIds.length) await admin.from('documents').delete().in('id', documentIds)
      }
      await admin
        .from('integration_connections')
        .delete()
        .eq('provider', 'zoom')
        .eq('external_account_id', accountId)
      await admin
        .from('integration_webhook_events')
        .update({ status: 'processed', processed_at: new Date().toISOString() })
        .eq('id', eventRow.id)
      return NextResponse.json({ ok: true })
    }

    const { data: connection } = await admin
      .from('integration_connections')
      .select('*')
      .eq('provider', 'zoom')
      .eq('external_account_id', accountId)
      .is('revoked_at', null)
      .maybeSingle()
    if (!connection) {
      await admin
        .from('integration_webhook_events')
        .update({ status: 'ignored', processed_at: new Date().toISOString() })
        .eq('id', eventRow.id)
      return NextResponse.json({ ok: true, ignored: true })
    }

    const object = body.payload?.object || {}
    const externalId = meetingExternalId(object)
    if (!externalId) throw new Error('Zoom meeting ID is missing.')
    const title = stringValue(object.meeting_topic) || stringValue(object.topic) || 'Zoom meeting notes'
    let summary: string | null = null
    let transcript: string | null = null

    if (eventType === 'meeting.summary_completed' || eventType === 'meeting.summary_recovered') {
      summary =
        stringValue(object.summary_content) ||
        stringValue(object.meeting_summary) ||
        stringValue(object.summary_overview)
    } else if (eventType === 'recording.transcript_completed') {
      const token = await validZoomAccessToken(admin, connection)
      const files = Array.isArray(object.recording_files)
        ? (object.recording_files as Array<Record<string, unknown>>)
        : []
      const transcriptFile = files.find(
        (file) => file.recording_type === 'audio_transcript' || file.file_type === 'TRANSCRIPT' || file.file_type === 'VTT',
      )
      const downloadUrl = transcriptFile ? stringValue(transcriptFile.download_url) : null
      if (downloadUrl) transcript = await downloadText(downloadUrl, token)
    } else if (eventType === 'meeting.aic_transcript_completed') {
      const token = await validZoomAccessToken(admin, connection)
      const meetingId = encodeURIComponent(encodeURIComponent(externalId))
      const transcriptResult = await zoomApi<Record<string, unknown>>(token, `/meetings/${meetingId}/transcript`)
      const downloadUrl = stringValue(transcriptResult.download_url)
      transcript = downloadUrl
        ? await downloadText(downloadUrl, token)
        : stringValue(transcriptResult.transcript_content)
    } else {
      await admin
        .from('integration_webhook_events')
        .update({ status: 'ignored', processed_at: new Date().toISOString() })
        .eq('id', eventRow.id)
      return NextResponse.json({ ok: true, ignored: true })
    }

    const imported = await importMeetingDocument(admin, connection.user_id, {
      provider: 'zoom',
      externalId,
      title,
      occurredAt:
        stringValue(object.meeting_start_time) || stringValue(object.start_time),
      sourceUrl: stringValue(object.summary_doc_url),
      summaryMarkdown: summary,
      transcript,
      metadata: {
        meeting_id: object.meeting_id || object.id || null,
        host_email: object.meeting_host_email || object.host_email || null,
      },
    })
    await admin
      .from('integration_webhook_events')
      .update({
        status: 'processed',
        document_id: imported.documentId,
        processed_at: new Date().toISOString(),
      })
      .eq('id', eventRow.id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[zoom-webhook] processing failed:', error)
    await admin
      .from('integration_webhook_events')
      .update({
        status: 'failed',
        error: error instanceof Error ? error.message.slice(0, 1_000) : 'Unknown error',
        processed_at: new Date().toISOString(),
      })
      .eq('id', eventRow.id)
    // A non-2xx lets Zoom retry transient failures. Dedup rows in `failed`
    // can be inspected and replayed operationally without duplicating docs.
    return NextResponse.json({ error: 'Event processing failed.' }, { status: 500 })
  }
}

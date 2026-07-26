import { WebhookHandler } from '@liveblocks/node'
import { NextRequest, NextResponse } from 'next/server'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import { bustDocumentCache } from '@/lib/actions/documents'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordStructuredEditorEvent } from '@/lib/structured-events'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const secret = process.env.LIVEBLOCKS_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json(
      { error: 'Liveblocks webhook is not configured.' },
      { status: 503 },
    )
  }

  const rawBody = await request.text()
  let event
  try {
    event = new WebhookHandler(secret).verifyRequest({
      headers: request.headers,
      rawBody,
    })
  } catch (error) {
    console.warn('[structured] rejected Liveblocks webhook:', error)
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 })
  }

  if (event.type !== 'ydocUpdated') {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const match = /^document-([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
    event.data.roomId,
  )
  if (!match) {
    return NextResponse.json({ ok: true, ignored: true })
  }

  try {
    const projection = await refreshStructuredProjection(match[1], {
      requireCurrent: true,
      liveblocksUpdatedAt: event.data.updatedAt,
    })
    if (!projection) {
      return NextResponse.json({ ok: true, ignored: true })
    }
    const lagMs = Math.max(
      0,
      Date.now() - new Date(event.data.updatedAt).getTime(),
    )
    if (lagMs >= 5_000) {
      await recordStructuredEditorEvent(createAdminClient(), {
        documentId: match[1],
        type: 'projection_lag',
        detail: { lagMs, roomId: event.data.roomId },
      })
    }
    await bustDocumentCache(match[1])
    return NextResponse.json({
      ok: true,
      documentId: match[1],
      projectedAt: projection.projected_at,
    })
  } catch (error) {
    console.error('[structured] webhook projection failed:', error)
    await recordStructuredEditorEvent(createAdminClient(), {
      documentId: match[1],
      type: 'projection_failure',
      detail: {
        message: error instanceof Error ? error.message : 'Unknown error',
        roomId: event.data.roomId,
      },
    })
    // A 5xx lets Liveblocks retry transient fetch/write failures.
    return NextResponse.json(
      { error: 'Projection refresh failed.' },
      { status: 503 },
    )
  }
}

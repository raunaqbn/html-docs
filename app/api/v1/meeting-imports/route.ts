import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { resolveAccountAuth } from '../_auth'
import { importMeetingDocument } from '@/lib/integrations/meeting-import'

const payloadSchema = z.object({
  provider: z.enum(['granola', 'zoom', 'manual', 'mcp']).default('manual'),
  external_id: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(300),
  occurred_at: z.string().datetime().nullable().optional(),
  source_url: z.string().url().nullable().optional(),
  summary_markdown: z.string().max(1_000_000).nullable().optional(),
  transcript: z.string().max(5_000_000).nullable().optional(),
  attendees: z
    .array(z.union([z.string().max(500), z.object({ name: z.string().max(300).optional(), email: z.string().email().optional() })]))
    .max(1_000)
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export async function POST(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }
  const parsed = payloadSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid meeting import.', details: parsed.error.flatten() },
      { status: 400 },
    )
  }
  try {
    const value = parsed.data
    const imported = await importMeetingDocument(auth.admin, auth.userId, {
      provider: value.provider,
      externalId: value.external_id,
      title: value.title,
      occurredAt: value.occurred_at,
      sourceUrl: value.source_url,
      summaryMarkdown: value.summary_markdown,
      transcript: value.transcript,
      attendees: value.attendees,
      metadata: value.metadata,
    })
    return NextResponse.json(
      {
        ...imported,
        url: `${req.nextUrl.origin}/documents/${imported.documentId}`,
      },
      { status: imported.created ? 201 : 200 },
    )
  } catch (error) {
    console.error('[meeting-imports] import failed:', error)
    return NextResponse.json({ error: 'Meeting import failed.' }, { status: 500 })
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import {
  recordStructuredEditorEvent,
  type StructuredEditorEventType,
} from '@/lib/structured-events'

const CLIENT_EVENTS = new Set<StructuredEditorEventType>([
  'editor_ready',
  'client_failure',
  'sync_failure',
  'undo_failure',
  'lost_input',
])

export async function POST(request: NextRequest) {
  const input = (await request.json().catch(() => null)) as {
    documentId?: unknown
    type?: unknown
    detail?: unknown
  } | null
  if (
    typeof input?.documentId !== 'string' ||
    typeof input.type !== 'string' ||
    !CLIENT_EVENTS.has(input.type as StructuredEditorEventType)
  ) {
    return NextResponse.json({ error: 'Invalid event.' }, { status: 400 })
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, input.documentId, {
    userId: user?.id,
    email: user?.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })
  if (!access.canView || access.editorEngine !== 'structured') {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
  }

  await recordStructuredEditorEvent(admin, {
    documentId: input.documentId,
    userId: user?.id,
    type: input.type as StructuredEditorEventType,
    detail:
      input.detail && typeof input.detail === 'object'
        ? (input.detail as Record<string, unknown>)
        : {},
  })
  return NextResponse.json({ ok: true })
}

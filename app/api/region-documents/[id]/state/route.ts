import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import {
  getRegionYjsSyncState,
  isRegionYjsClientEnabled,
  persistRegionYjsUpdate,
} from '@/lib/region-yjs'

export const runtime = 'nodejs'

async function requestAccess(request: NextRequest, documentId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let credential =
    request.headers.get('x-doc-token')?.trim() ||
    request.nextUrl.searchParams.get('token')
  if (!credential) {
    const referer = request.headers.get('referer')
    try {
      if (referer) {
        const url = new URL(referer)
        credential = url.searchParams.get('token')
        const shortLink = /^\/s\/([^/]+)$/.exec(url.pathname)
        if (!credential && shortLink) credential = shortLink[1]
      }
    } catch {
      // Missing/malformed referrers simply provide no share credential.
    }
  }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user?.id,
    email: user?.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
    shareCredential: credential,
  })
  return { access, admin, user }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const { access, admin } = await requestAccess(request, id)
  if (!access.exists) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }
  if (
    !isRegionYjsClientEnabled() ||
    !access.canView ||
    access.editorEngine !== 'regions' ||
    access.regionSyncEngine !== 'yjs'
  ) {
    return NextResponse.json(
      { enabled: false, error: 'Region Yjs is not enabled.' },
      { status: 409 },
    )
  }

  const stateVector = request.nextUrl.searchParams.get('stateVector')
  if (stateVector && stateVector.length > 100_000) {
    return NextResponse.json(
      { error: 'State vector is too large.' },
      { status: 413 },
    )
  }

  try {
    const state = await getRegionYjsSyncState({
      documentId: id,
      admin,
      stateVectorBase64: stateVector,
    })
    return NextResponse.json({
      enabled: true,
      update: state.updateBase64,
      managedRegionKeys: state.managedRegionKeys,
      latestUpdateId: state.latestUpdateId,
      generation: state.generation,
      editable: access.canEdit,
    })
  } catch (error) {
    console.error('[region-yjs] state read failed:', error)
    return NextResponse.json(
      { error: 'Collaborative region state could not be loaded.' },
      { status: 503 },
    )
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const { access, admin, user } = await requestAccess(request, id)
  if (!access.exists) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }
  if (
    !isRegionYjsClientEnabled() ||
    !access.canEdit ||
    access.editorEngine !== 'regions' ||
    access.regionSyncEngine !== 'yjs'
  ) {
    return NextResponse.json({ error: 'Edit access denied.' }, { status: 403 })
  }

  const input = (await request.json().catch(() => null)) as {
    update?: unknown
    generation?: unknown
  } | null
  if (typeof input?.update !== 'string' || !input.update) {
    return NextResponse.json(
      { error: 'A base64 Yjs update is required.' },
      { status: 400 },
    )
  }
  if (input.update.length > 1_400_000) {
    return NextResponse.json({ error: 'Update is too large.' }, { status: 413 })
  }
  if (
    typeof input.generation !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      input.generation,
    )
  ) {
    return NextResponse.json(
      { error: 'A valid collaboration generation is required.' },
      { status: 400 },
    )
  }

  try {
    const saved = await persistRegionYjsUpdate({
      documentId: id,
      updateBase64: input.update,
      generation: input.generation,
      userId: user?.id,
      admin,
    })
    return NextResponse.json({
      ok: true,
      updateHash: saved.updateHash,
      latestUpdateId: saved.latestUpdateId,
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Collaborative update failed.'
    console.error('[region-yjs] update failed:', error)
    const staleGeneration = /generation is stale/i.test(message)
    const revisionConflict = /revision changed/i.test(message)
    const status = staleGeneration || revisionConflict
      ? 409
      : /base64|Yjs|unknown region|contains markup|between 1 byte/i.test(message)
        ? 400
        : 503
    return NextResponse.json(
      {
        error: message,
        code: staleGeneration
          ? 'stale_generation'
          : revisionConflict
            ? 'revision_conflict'
            : 'collaboration_update_failed',
      },
      { status },
    )
  }
}

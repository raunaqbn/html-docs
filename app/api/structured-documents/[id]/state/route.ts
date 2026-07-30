import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import {
  getStructuredProjection,
  getStructuredSyncState,
  persistStructuredYjsUpdate,
  refreshStructuredProjection,
} from '@/lib/structured-documents'
import { bustDocumentCache } from '@/lib/document-cache'
import { normalizeStructuredTheme } from '@html-docs/editor/structured/types'

export const runtime = 'nodejs'

async function requestAccess(request: NextRequest, documentId: string) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let credential = request.nextUrl.searchParams.get('token')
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
  if (!access.canView || access.editorEngine !== 'structured') {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
  }

  const stateVector = request.nextUrl.searchParams.get('stateVector')
  if (stateVector && stateVector.length > 100_000) {
    return NextResponse.json({ error: 'State vector is too large.' }, { status: 413 })
  }

  try {
    const state = await getStructuredSyncState({
      documentId: id,
      admin,
      stateVectorBase64: stateVector,
    })
    return NextResponse.json({
      update: state.updateBase64,
      editable: access.canEdit,
      projectedAt: state.projectedAt,
      yjsUpdatedAt: state.yjsUpdatedAt,
    })
  } catch (error) {
    console.error('[structured] Supabase state read failed:', error)
    return NextResponse.json(
      { error: 'The structured document could not be loaded.' },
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
  if (!access.canEdit || access.editorEngine !== 'structured') {
    return NextResponse.json({ error: 'Edit access denied.' }, { status: 403 })
  }

  const input = (await request.json().catch(() => null)) as {
    update?: unknown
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

  try {
    const saved = await persistStructuredYjsUpdate({
      documentId: id,
      updateBase64: input.update,
      userId: user?.id,
      admin,
    })
    await bustDocumentCache(id)
    return NextResponse.json({
      ok: true,
      updateHash: saved.updateHash,
      projectedAt: saved.projection.projected_at,
      yjsUpdatedAt: saved.projection.yjs_updated_at,
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Structured update failed.'
    console.error('[structured] Supabase update failed:', error)
    const status =
      /base64|Yjs|between 1 byte|too large/i.test(message) ? 400 : 503
    return NextResponse.json({ error: message }, { status })
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const { access, admin } = await requestAccess(request, id)
  if (!access.exists) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }
  if (!access.canEdit || access.editorEngine !== 'structured') {
    return NextResponse.json({ error: 'Edit access denied.' }, { status: 403 })
  }

  const input = (await request.json().catch(() => null)) as {
    pageMode?: unknown
  } | null
  if (input?.pageMode !== 'paged' && input?.pageMode !== 'pageless') {
    return NextResponse.json(
      { error: 'pageMode must be "paged" or "pageless".' },
      { status: 400 },
    )
  }

  try {
    const projection = await getStructuredProjection(id, admin)
    if (!projection) {
      return NextResponse.json(
        { error: 'Structured projection not found.' },
        { status: 404 },
      )
    }
    const theme = normalizeStructuredTheme({
      ...projection.theme,
      pageMode: input.pageMode,
    })
    const { error } = await admin
      .from('structured_document_projections')
      .update({ theme })
      .eq('document_id', id)
    if (error) throw error

    const refreshed = await refreshStructuredProjection(id, {
      admin,
      requireCurrent: true,
    })
    if (!refreshed) throw new Error('Structured projection could not be refreshed.')
    await bustDocumentCache(id)
    return NextResponse.json({ ok: true, theme: refreshed.theme })
  } catch (error) {
    console.error('[structured] Page format update failed:', error)
    return NextResponse.json(
      { error: 'The page format could not be saved.' },
      { status: 503 },
    )
  }
}

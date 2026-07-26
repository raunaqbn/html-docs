import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import { getDocument } from '@/lib/actions/documents'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function readShareCredential(request: NextRequest) {
  let credential =
    request.headers.get('x-doc-token')?.trim() ||
    request.nextUrl.searchParams.get('token')
  if (credential) return credential

  const referer = request.headers.get('referer')
  if (!referer) return undefined
  try {
    const url = new URL(referer)
    credential = url.searchParams.get('token')
    const shortLink = /^\/s\/([^/]+)$/.exec(url.pathname)
    if (!credential && shortLink) credential = shortLink[1]
    return credential || undefined
  } catch {
    return undefined
  }
}

/**
 * Returns a fresh, session-authorized editor snapshot without navigating or
 * remounting the document page. Docsmith uses this after successful edits so
 * the viewer can reconcile server-authoritative content while its Realtime
 * voice session stays connected.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, id, {
    userId: user?.id,
    email: user?.email,
    isSystemAdmin: isAdmin(user),
    shareCredential: readShareCredential(request),
  })

  if (!access.exists) {
    return NextResponse.json(
      { error: 'Document not found.' },
      { status: 404 },
    )
  }
  if (!access.canView) {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
  }

  try {
    const document = await getDocument(id)
    if (!document) {
      return NextResponse.json(
        { error: 'Document not found.' },
        { status: 404 },
      )
    }
    return NextResponse.json(
      { document },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
        },
      },
    )
  } catch (error) {
    console.error('[document-refresh] snapshot failed:', error)
    return NextResponse.json(
      { error: 'The document could not be refreshed.' },
      { status: 500 },
    )
  }
}

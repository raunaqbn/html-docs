import { Liveblocks } from "@liveblocks/node"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { isAdmin, ssoProviderId } from "@/lib/auth/admin"
import { resolveDocumentRealtimeAccess } from "@/lib/access/document-access"

// Stable color palette. Each user always gets the same color (derived from
// their id) so the presence avatar doesn't flicker between sessions.
const COLORS = [
  "#E57373", "#F06292", "#BA68C8", "#9575CD",
  "#7986CB", "#64B5F6", "#4FC3F7", "#4DD0E1",
  "#4DB6AC", "#81C784", "#AED581", "#DCE775",
  "#FFD54F", "#FFB74D", "#FF8A65", "#A1887F",
]

function colorFor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return COLORS[Math.abs(hash) % COLORS.length]
}

// Lazily initialize Liveblocks to avoid build-time errors when env var is missing
let liveblocksInstance: Liveblocks | null = null

function getLiveblocks(): Liveblocks | null {
  if (!liveblocksInstance) {
    const secret = process.env.LIVEBLOCKS_SECRET_KEY
    if (!secret || !secret.startsWith('sk_')) {
      return null
    }
    liveblocksInstance = new Liveblocks({ secret })
  }
  return liveblocksInstance
}

export async function POST(request: NextRequest) {
  const liveblocks = getLiveblocks()

  // If Liveblocks is not configured, return a mock response for development
  if (!liveblocks) {
    return NextResponse.json(
      { error: "Liveblocks not configured" },
      { status: 503 }
    )
  }

  const input = (await request.json().catch(() => null)) as {
    room?: unknown
    token?: unknown
  } | null
  const room = typeof input?.room === 'string' ? input.room : ''
  const match = /^document-([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
    room,
  )
  if (!match) {
    return NextResponse.json({ error: 'Invalid Liveblocks room.' }, { status: 400 })
  }
  const documentId = match[1]

  // Resolve the signed-in user from the Supabase auth cookie.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let userId: string
  let userInfo: { name: string; email: string; color: string }
  let anonymousSessionId: string | null = null

  if (user) {
    const meta = user.user_metadata as Record<string, unknown> | undefined
    const displayName =
      (meta?.display_name as string | undefined) ||
      (meta?.full_name as string | undefined) ||
      (meta?.name as string | undefined) ||
      user.email?.split('@')[0] ||
      'You'
    userId = user.id
    userInfo = {
      name: displayName,
      email: user.email ?? '',
      color: colorFor(user.id),
    }
  } else {
    // Keep anonymous presence stable across token refreshes without treating
    // the guest as an authenticated editor.
    const existing = request.cookies.get('html-docs-liveblocks-guest')?.value
    const anonId =
      existing && /^anon-[a-z0-9-]{6,80}$/i.test(existing)
        ? existing
        : `anon-${crypto.randomUUID()}`
    anonymousSessionId = existing ? null : anonId
    userId = anonId
    userInfo = {
      name: `Guest ${anonId.slice(-4)}`,
      email: '',
      color: colorFor(anonId),
    }
  }

  let credential =
    typeof input?.token === 'string' && input.token.trim()
      ? input.token.trim()
      : null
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
      // A malformed/missing referrer simply provides no link credential.
    }
  }

  const access = await resolveDocumentRealtimeAccess(
    createAdminClient(),
    documentId,
    {
      userId: user?.id,
      email: user?.email,
      isSystemAdmin: isAdmin(user),
      ssoProviderId: ssoProviderId(user),
      shareCredential: credential,
    },
  )
  if (!access.exists) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 })
  }
  if (!access.canView) {
    return NextResponse.json({ error: 'Room access denied.' }, { status: 403 })
  }

  const session = liveblocks.prepareSession(userId, { userInfo })
  session.allow(room, access.canEdit ? session.FULL_ACCESS : session.READ_ACCESS)

  const { status, body } = await session.authorize()
  const response = new NextResponse(body, { status })
  if (anonymousSessionId) {
    response.cookies.set('html-docs-liveblocks-guest', anonymousSessionId, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    })
  }
  return response
}

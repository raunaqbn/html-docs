import { Liveblocks } from "@liveblocks/node"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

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

  // Resolve the actual signed-in user from the Supabase auth cookie. If
  // they're not signed in, fall back to a per-session anonymous identity
  // (the app supports anonymous viewers and commenters).
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  let userId: string
  let userInfo: { name: string; email: string; color: string }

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
    // Anonymous viewer — fresh per request. Color stable to the random id.
    const anonId = `anon-${Math.random().toString(36).substring(2, 9)}`
    userId = anonId
    userInfo = {
      name: `Guest ${anonId.slice(-4)}`,
      email: '',
      color: colorFor(anonId),
    }
  }

  // Get the room from the request body
  const { room } = await request.json()

  // Create a session for the user
  const session = liveblocks.prepareSession(userId, { userInfo })

  // Give the user access to the room
  session.allow(room, session.FULL_ACCESS)

  // Authorize the user and return the result
  const { status, body } = await session.authorize()
  return new NextResponse(body, { status })
}

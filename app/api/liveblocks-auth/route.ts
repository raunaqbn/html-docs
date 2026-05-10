import { Liveblocks } from "@liveblocks/node"
import { NextRequest, NextResponse } from "next/server"

// Generate a random color for the user
const COLORS = [
  "#E57373", "#F06292", "#BA68C8", "#9575CD", 
  "#7986CB", "#64B5F6", "#4FC3F7", "#4DD0E1",
  "#4DB6AC", "#81C784", "#AED581", "#DCE775",
  "#FFD54F", "#FFB74D", "#FF8A65", "#A1887F",
]

function getRandomColor() {
  return COLORS[Math.floor(Math.random() * COLORS.length)]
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

  // For now, we'll use a mock user. In production, this would be replaced with actual auth.
  const userId = `user-${Math.random().toString(36).substring(2, 9)}`
  const userColor = getRandomColor()
  
  // Get the room from the request body
  const { room } = await request.json()
  
  // Create a session for the user
  const session = liveblocks.prepareSession(userId, {
    userInfo: {
      name: `User ${userId.slice(-4)}`,
      email: `${userId}@example.com`,
      color: userColor,
    },
  })

  // Give the user access to the room
  session.allow(room, session.FULL_ACCESS)

  // Authorize the user and return the result
  const { status, body } = await session.authorize()
  return new NextResponse(body, { status })
}

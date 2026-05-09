import { Liveblocks } from "@liveblocks/node"
import { NextRequest, NextResponse } from "next/server"

const liveblocks = new Liveblocks({
  secret: process.env.LIVEBLOCKS_SECRET_KEY!,
})

// Generate a random color for the user
function getRandomColor(): string {
  const colors = [
    "#E57373", "#F06292", "#BA68C8", "#9575CD",
    "#7986CB", "#64B5F6", "#4FC3F7", "#4DD0E1",
    "#4DB6AC", "#81C784", "#AED581", "#DCE775",
    "#FFD54F", "#FFB74D", "#FF8A65", "#A1887F",
  ]
  return colors[Math.floor(Math.random() * colors.length)]
}

export async function POST(request: NextRequest) {
  // In production, you would get the user from your auth system
  // For now, we'll create a mock user based on session
  const body = await request.json()
  const { room } = body
  
  // Generate a consistent user ID for this session
  // In production, this would come from your auth system
  const userId = `user-${Math.random().toString(36).substr(2, 9)}`
  const userColor = getRandomColor()
  
  const session = liveblocks.prepareSession(userId, {
    userInfo: {
      name: `User ${userId.slice(-4)}`,
      email: `${userId}@example.com`,
      color: userColor,
    },
  })

  // Give the user access to the room
  session.allow(room, session.FULL_ACCESS)

  const { status, body: responseBody } = await session.authorize()
  
  return new NextResponse(responseBody, { status })
}

import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  const challenge = process.env.OPENAI_APPS_CHALLENGE
  if (!challenge) return new NextResponse('Not configured', { status: 404 })
  return new NextResponse(challenge, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}

import { NextRequest, NextResponse } from 'next/server'
import { documentSharingApi, sharingInputSchema } from '@/lib/document-sharing-api'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: Context) {
  const { id } = await params
  const result = await documentSharingApi(req, id)
  return result.ok
    ? NextResponse.json(result.value)
    : NextResponse.json({ error: result.error }, { status: result.status })
}

export async function PATCH(req: NextRequest, { params }: Context) {
  const { id } = await params
  const parsed = sharingInputSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: 'Expected { visibility: "private" | "unlisted" | "public", share_can_edit?: boolean }.' }, { status: 400 })
  }
  const result = await documentSharingApi(req, id, parsed.data)
  return result.ok
    ? NextResponse.json(result.value)
    : NextResponse.json({ error: result.error }, { status: result.status })
}

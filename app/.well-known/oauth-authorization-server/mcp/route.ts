import type { NextRequest } from 'next/server'
import { GET as authorizationServerMetadata } from '../route'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  return authorizationServerMetadata(req)
}

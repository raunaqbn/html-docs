import { NextRequest, NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const appBase =
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || req.nextUrl.origin
  return NextResponse.json(
    {
      resource: `${appBase}/mcp`,
      authorization_servers: [appBase],
      scopes_supported: ['documents:read', 'documents:write', 'offline_access'],
      bearer_methods_supported: ['header'],
      resource_documentation: `${appBase}/developers#mcp-server`,
    },
    {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  )
}

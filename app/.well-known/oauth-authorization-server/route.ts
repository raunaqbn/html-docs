import { NextRequest, NextResponse } from 'next/server'
import { oauthBaseUrl, OAUTH_SCOPES } from '@/lib/oauth-server'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const base = oauthBaseUrl(req.nextUrl.origin)
  return NextResponse.json(
    {
      issuer: base,
      authorization_endpoint: `${base}/oauth/authorize`,
      token_endpoint: `${base}/oauth/token`,
      registration_endpoint: `${base}/oauth/register`,
      revocation_endpoint: `${base}/oauth/revoke`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [...OAUTH_SCOPES],
      service_documentation: `${base}/developers#mcp-server`,
    },
    {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  )
}

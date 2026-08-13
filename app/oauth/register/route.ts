import { randomBytes } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createAdminClient } from '@/lib/supabase/admin'
import { validRedirectUri } from '@/lib/oauth-server'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

const registration = z.object({
  client_name: z.string().trim().min(1).max(200).default('MCP Client'),
  client_uri: z.string().url().max(2_000).optional(),
  logo_uri: z.string().url().max(2_000).optional(),
  redirect_uris: z.array(z.string().max(2_000)).min(1).max(10),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
  token_endpoint_auth_method: z.literal('none').default('none'),
})

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const limited = checkRateLimit(`oauth-register:${ip}`, 'write')
  if (!limited.ok) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers: { 'Retry-After': String(limited.retryAfter) } })
  }
  const parsed = registration.safeParse(await req.json().catch(() => null))
  if (!parsed.success || parsed.data.redirect_uris.some((uri) => !validRedirectUri(uri))) {
    return NextResponse.json({ error: 'invalid_client_metadata' }, { status: 400 })
  }
  const grantTypes = parsed.data.grant_types || ['authorization_code', 'refresh_token']
  const responseTypes = parsed.data.response_types || ['code']
  if (grantTypes.some((value) => !['authorization_code', 'refresh_token'].includes(value)) || responseTypes.some((value) => value !== 'code')) {
    return NextResponse.json({ error: 'invalid_client_metadata' }, { status: 400 })
  }
  const clientId = `hdc_${randomBytes(24).toString('base64url')}`
  const { error } = await createAdminClient().from('oauth_clients').insert({
    client_id: clientId,
    client_name: parsed.data.client_name,
    client_uri: parsed.data.client_uri || null,
    logo_uri: parsed.data.logo_uri || null,
    redirect_uris: parsed.data.redirect_uris,
    grant_types: grantTypes,
    response_types: responseTypes,
    token_endpoint_auth_method: 'none',
  })
  if (error) return NextResponse.json({ error: 'server_error' }, { status: 500 })
  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1_000),
      client_name: parsed.data.client_name,
      client_uri: parsed.data.client_uri,
      logo_uri: parsed.data.logo_uri,
      redirect_uris: parsed.data.redirect_uris,
      grant_types: grantTypes,
      response_types: responseTypes,
      token_endpoint_auth_method: 'none',
    },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  )
}

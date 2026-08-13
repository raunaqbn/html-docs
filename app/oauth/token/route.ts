import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  exchangeAuthorizationCode,
  rotateRefreshToken,
} from '@/lib/oauth-server'
import { checkRateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

function oauthError(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const limited = checkRateLimit(`oauth-token:${ip}`, 'write')
  if (!limited.ok) return oauthError('temporarily_unavailable', 429)
  const form = await req.formData().catch(() => null)
  if (!form) return oauthError('invalid_request')
  const grantType = String(form.get('grant_type') || '')
  const clientId = String(form.get('client_id') || '')
  if (!clientId) return oauthError('invalid_client', 401)
  try {
    const admin = createAdminClient()
    let tokens
    if (grantType === 'authorization_code') {
      tokens = await exchangeAuthorizationCode(admin, {
        code: String(form.get('code') || ''),
        clientId,
        redirectUri: String(form.get('redirect_uri') || ''),
        codeVerifier: String(form.get('code_verifier') || ''),
        resource: form.get('resource') ? String(form.get('resource')) : null,
      })
    } else if (grantType === 'refresh_token') {
      tokens = await rotateRefreshToken(admin, {
        refreshToken: String(form.get('refresh_token') || ''),
        clientId,
        resource: form.get('resource') ? String(form.get('resource')) : null,
      })
    } else return oauthError('unsupported_grant_type')
    return NextResponse.json(tokens, { headers: { 'Cache-Control': 'no-store', Pragma: 'no-cache' } })
  } catch (error) {
    const code = error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : 'server_error'
    return oauthError(code, code === 'server_error' ? 500 : 400)
  }
}

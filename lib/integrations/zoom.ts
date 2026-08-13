import { createHmac, timingSafeEqual } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  decryptIntegrationSecret,
  encryptIntegrationSecret,
} from './crypto'

type AdminClient = ReturnType<typeof createAdminClient>
const ZOOM_API = 'https://api.zoom.us/v2'

function zoomConfig() {
  const clientId = process.env.ZOOM_CLIENT_ID
  const clientSecret = process.env.ZOOM_CLIENT_SECRET
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  const redirectUri =
    process.env.ZOOM_REDIRECT_URI ||
    (appUrl ? `${appUrl}/api/integrations/zoom/callback` : '')
  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Zoom OAuth is not configured.')
  }
  return { clientId, clientSecret, redirectUri }
}

function stateSecret(): string {
  const secret = process.env.INTEGRATION_ENCRYPTION_KEY
  if (!secret) throw new Error('INTEGRATION_ENCRYPTION_KEY is not configured.')
  return secret
}

export function createZoomOAuthState(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ userId, exp: Date.now() + 10 * 60_000 }),
  ).toString('base64url')
  const signature = createHmac('sha256', stateSecret()).update(payload).digest('base64url')
  return `${payload}.${signature}`
}

export function verifyZoomOAuthState(state: string): { userId: string } | null {
  const [payload, signature] = state.split('.')
  if (!payload || !signature) return null
  const expected = createHmac('sha256', stateSecret()).update(payload).digest()
  const supplied = Buffer.from(signature, 'base64url')
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      userId?: string
      exp?: number
    }
    if (!parsed.userId || !parsed.exp || parsed.exp < Date.now()) return null
    return { userId: parsed.userId }
  } catch {
    return null
  }
}

export function zoomAuthorizeUrl(userId: string): string {
  const { clientId, redirectUri } = zoomConfig()
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state: createZoomOAuthState(userId),
  })
  return `https://zoom.us/oauth/authorize?${params}`
}

type ZoomToken = {
  access_token: string
  refresh_token?: string
  expires_in: number
  scope?: string
  account_id?: string
}

async function tokenRequest(params: URLSearchParams): Promise<ZoomToken> {
  const { clientId, clientSecret } = zoomConfig()
  const response = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params,
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) throw new Error(`Zoom token exchange failed (${response.status}).`)
  return (await response.json()) as ZoomToken
}

export async function exchangeZoomCode(code: string): Promise<ZoomToken> {
  const { redirectUri } = zoomConfig()
  return tokenRequest(
    new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
  )
}

export async function zoomApi<T>(accessToken: string, path: string): Promise<T> {
  const response = await fetch(`${ZOOM_API}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(25_000),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    throw new Error(`Zoom API ${response.status}: ${detail.slice(0, 300)}`)
  }
  return (await response.json()) as T
}

export async function saveZoomConnection(
  admin: AdminClient,
  userId: string,
  token: ZoomToken,
): Promise<void> {
  const profile = await zoomApi<{ id: string; account_id?: string; email?: string }>(
    token.access_token,
    '/users/me',
  )
  const accountId = token.account_id || profile.account_id || profile.id
  const now = new Date().toISOString()
  const { error } = await admin.from('integration_connections').upsert(
    {
      user_id: userId,
      provider: 'zoom',
      external_account_id: accountId,
      external_account_email: profile.email || null,
      access_token_encrypted: encryptIntegrationSecret(token.access_token),
      refresh_token_encrypted: token.refresh_token
        ? encryptIntegrationSecret(token.refresh_token)
        : null,
      token_expires_at: new Date(Date.now() + token.expires_in * 1_000).toISOString(),
      scopes: token.scope?.split(/\s+/).filter(Boolean) || [],
      metadata: { zoom_user_id: profile.id },
      revoked_at: null,
      updated_at: now,
    },
    { onConflict: 'user_id,provider,external_account_id' },
  )
  if (error) throw error
}

export async function validZoomAccessToken(
  admin: AdminClient,
  connection: {
    id: string
    access_token_encrypted: string
    refresh_token_encrypted?: string | null
    token_expires_at?: string | null
  },
): Promise<string> {
  const expiresAt = connection.token_expires_at
    ? new Date(connection.token_expires_at).getTime()
    : 0
  if (expiresAt > Date.now() + 60_000) {
    return decryptIntegrationSecret(connection.access_token_encrypted)
  }
  if (!connection.refresh_token_encrypted) throw new Error('Zoom refresh token is unavailable.')
  const refreshed = await tokenRequest(
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: decryptIntegrationSecret(connection.refresh_token_encrypted),
    }),
  )
  await admin
    .from('integration_connections')
    .update({
      access_token_encrypted: encryptIntegrationSecret(refreshed.access_token),
      refresh_token_encrypted: refreshed.refresh_token
        ? encryptIntegrationSecret(refreshed.refresh_token)
        : connection.refresh_token_encrypted,
      token_expires_at: new Date(Date.now() + refreshed.expires_in * 1_000).toISOString(),
      scopes: refreshed.scope?.split(/\s+/).filter(Boolean) || [],
      updated_at: new Date().toISOString(),
    })
    .eq('id', connection.id)
  return refreshed.access_token
}

export async function revokeZoomToken(accessToken: string): Promise<void> {
  const { clientId, clientSecret } = zoomConfig()
  await fetch('https://zoom.us/oauth/revoke', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ token: accessToken }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => undefined)
}

export function verifyZoomWebhook(rawBody: string, timestamp: string, signature: string): boolean {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
  if (!secret || !timestamp || !signature) return false
  const seconds = Number(timestamp)
  if (!Number.isFinite(seconds) || Math.abs(Date.now() - seconds * 1_000) > 5 * 60_000) return false
  const expected = `v0=${createHmac('sha256', secret)
    .update(`v0:${timestamp}:${rawBody}`)
    .digest('hex')}`
  const expectedBuffer = Buffer.from(expected)
  const suppliedBuffer = Buffer.from(signature)
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer)
}

export function zoomValidationResponse(plainToken: string) {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
  if (!secret) throw new Error('ZOOM_WEBHOOK_SECRET_TOKEN is not configured.')
  return {
    plainToken,
    encryptedToken: createHmac('sha256', secret).update(plainToken).digest('hex'),
  }
}

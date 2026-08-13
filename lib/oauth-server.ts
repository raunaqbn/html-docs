import { createHash, randomBytes } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'

type AdminClient = ReturnType<typeof createAdminClient>
export const OAUTH_SCOPES = ['documents:read', 'documents:write', 'offline_access'] as const

export function oauthBaseUrl(origin?: string): string {
  return (process.env.NEXT_PUBLIC_APP_URL || origin || 'https://www.html-docs.com').replace(/\/$/, '')
}

export function oauthResource(origin?: string): string {
  return `${oauthBaseUrl(origin)}/mcp`
}

export function hashOAuthSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

function randomSecret(prefix: string): string {
  return `${prefix}${randomBytes(32).toString('base64url')}`
}

export function normalizeScopes(scope?: string | null): string {
  const requested = (scope || 'documents:read documents:write offline_access')
    .split(/\s+/)
    .filter(Boolean)
  const allowed = requested.filter((value) => (OAUTH_SCOPES as readonly string[]).includes(value))
  if (allowed.length !== requested.length || allowed.length === 0) {
    throw new Error('invalid_scope')
  }
  return Array.from(new Set(allowed)).join(' ')
}

export function validRedirectUri(value: string): boolean {
  try {
    const url = new URL(value)
    if (url.hash || url.username || url.password) return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch {
    return false
  }
}

export async function validateAuthorizationRequest(
  admin: AdminClient,
  input: {
    clientId: string
    redirectUri: string
    responseType: string
    codeChallenge: string
    codeChallengeMethod: string
    resource?: string | null
    scope?: string | null
  },
) {
  if (input.responseType !== 'code') throw new Error('unsupported_response_type')
  if (!input.codeChallenge || input.codeChallengeMethod !== 'S256') throw new Error('invalid_request')
  const { data: client } = await admin
    .from('oauth_clients')
    .select('*')
    .eq('client_id', input.clientId)
    .maybeSingle()
  if (!client || !client.redirect_uris?.includes(input.redirectUri)) throw new Error('invalid_client')
  const resource = input.resource || oauthResource()
  if (resource !== oauthResource()) throw new Error('invalid_target')
  return { client, resource, scope: normalizeScopes(input.scope) }
}

export async function issueAuthorizationCode(
  admin: AdminClient,
  input: {
    userId: string
    clientId: string
    redirectUri: string
    codeChallenge: string
    resource: string
    scope: string
  },
): Promise<string> {
  const code = randomSecret('hdoc_')
  const { error } = await admin.from('oauth_authorization_codes').insert({
    code_hash: hashOAuthSecret(code),
    user_id: input.userId,
    client_id: input.clientId,
    redirect_uri: input.redirectUri,
    code_challenge: input.codeChallenge,
    resource: input.resource,
    scope: input.scope,
    expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
  })
  if (error) throw error
  await admin.from('oauth_grants').upsert(
    {
      user_id: input.userId,
      client_id: input.clientId,
      scope: input.scope,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,client_id' },
  )
  return code
}

export async function exchangeAuthorizationCode(
  admin: AdminClient,
  input: {
    code: string
    clientId: string
    redirectUri: string
    codeVerifier: string
    resource?: string | null
  },
) {
  const { data: codeRow } = await admin
    .from('oauth_authorization_codes')
    .select('*')
    .eq('code_hash', hashOAuthSecret(input.code))
    .eq('client_id', input.clientId)
    .maybeSingle()
  if (
    !codeRow ||
    codeRow.used_at ||
    new Date(codeRow.expires_at).getTime() <= Date.now() ||
    codeRow.redirect_uri !== input.redirectUri ||
    (input.resource && codeRow.resource !== input.resource)
  ) throw new Error('invalid_grant')
  const challenge = createHash('sha256').update(input.codeVerifier).digest('base64url')
  if (challenge !== codeRow.code_challenge) throw new Error('invalid_grant')

  const usedAt = new Date().toISOString()
  const { data: consumed } = await admin
    .from('oauth_authorization_codes')
    .update({ used_at: usedAt })
    .eq('id', codeRow.id)
    .is('used_at', null)
    .select('id')
    .maybeSingle()
  if (!consumed) throw new Error('invalid_grant')
  return issueTokens(admin, {
    userId: codeRow.user_id,
    clientId: codeRow.client_id,
    resource: codeRow.resource,
    scope: codeRow.scope,
  })
}

async function issueTokens(
  admin: AdminClient,
  input: { userId: string; clientId: string; resource: string; scope: string },
) {
  const accessToken = randomSecret('hdoa_')
  const refreshToken = randomSecret('hdor_')
  const accessExpiresAt = new Date(Date.now() + 60 * 60_000)
  const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000)
  const { error } = await admin.from('oauth_tokens').insert({
    access_token_hash: hashOAuthSecret(accessToken),
    refresh_token_hash: hashOAuthSecret(refreshToken),
    user_id: input.userId,
    client_id: input.clientId,
    resource: input.resource,
    scope: input.scope,
    access_expires_at: accessExpiresAt.toISOString(),
    refresh_expires_at: refreshExpiresAt.toISOString(),
  })
  if (error) throw error
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 3600,
    refresh_token: refreshToken,
    scope: input.scope,
  }
}

export async function rotateRefreshToken(
  admin: AdminClient,
  input: { refreshToken: string; clientId: string; resource?: string | null },
) {
  const { data: row } = await admin
    .from('oauth_tokens')
    .select('*')
    .eq('refresh_token_hash', hashOAuthSecret(input.refreshToken))
    .eq('client_id', input.clientId)
    .maybeSingle()
  if (!row || row.revoked_at || new Date(row.refresh_expires_at).getTime() <= Date.now()) {
    throw new Error('invalid_grant')
  }
  if (input.resource && input.resource !== row.resource) throw new Error('invalid_target')
  const now = new Date().toISOString()
  const { data: revoked } = await admin
    .from('oauth_tokens')
    .update({ revoked_at: now, updated_at: now })
    .eq('id', row.id)
    .is('revoked_at', null)
    .select('id')
    .maybeSingle()
  if (!revoked) throw new Error('invalid_grant')
  return issueTokens(admin, {
    userId: row.user_id,
    clientId: row.client_id,
    resource: row.resource,
    scope: row.scope,
  })
}

import { createHash, randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'

const TOKEN_PREFIX = 'htd_'
const PREFIX_DISPLAY_LEN = 12 // e.g. "htd_abc12345" — first 8 chars of secret + tag

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

export interface MintedToken {
  id: string
  rawToken: string
  prefix: string
  name: string
  createdAt: string
}

export async function mintToken({
  userId,
  name,
}: {
  userId: string
  name: string
}): Promise<MintedToken> {
  const secret = randomBytes(24).toString('base64url')
  const rawToken = `${TOKEN_PREFIX}${secret}`
  const prefix = rawToken.slice(0, PREFIX_DISPLAY_LEN)
  const tokenHash = sha256Hex(rawToken)

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('personal_access_tokens')
    .insert({ user_id: userId, name, prefix, token_hash: tokenHash })
    .select('id, created_at')
    .single()

  if (error || !data) {
    throw new Error(`Failed to mint token: ${error?.message ?? 'unknown error'}`)
  }

  return {
    id: data.id,
    rawToken,
    prefix,
    name,
    createdAt: data.created_at,
  }
}

export interface TokenSummary {
  id: string
  name: string
  prefix: string
  lastUsedAt: string | null
  createdAt: string
}

export async function listTokens(userId: string): Promise<TokenSummary[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('personal_access_tokens')
    .select('id, name, prefix, last_used_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw new Error(`Failed to list tokens: ${error.message}`)
  return (data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    prefix: t.prefix,
    lastUsedAt: t.last_used_at,
    createdAt: t.created_at,
  }))
}

export async function revokeToken({
  userId,
  tokenId,
}: {
  userId: string
  tokenId: string
}): Promise<boolean> {
  const admin = createAdminClient()
  const { error } = await admin
    .from('personal_access_tokens')
    .delete()
    .eq('id', tokenId)
    .eq('user_id', userId)
  if (error) throw new Error(`Failed to revoke token: ${error.message}`)
  return true
}

/**
 * Verify a raw bearer token. Returns the owning user_id, or null on miss.
 * Updates `last_used_at` on success (best-effort; failure is swallowed).
 */
export async function verifyToken(rawToken: string): Promise<{ userId: string } | null> {
  if (!rawToken || !rawToken.startsWith(TOKEN_PREFIX)) return null
  const tokenHash = sha256Hex(rawToken)

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('personal_access_tokens')
    .select('id, user_id')
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (error || !data) return null

  await admin
    .from('personal_access_tokens')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', data.id)

  return { userId: data.user_id }
}

/**
 * Read the bearer token from a Request's Authorization header.
 * Accepts "Bearer <token>" (case-insensitive).
 */
export function readBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization') ?? req.headers.get('Authorization')
  if (!auth) return null
  const match = /^bearer\s+(.+)$/i.exec(auth.trim())
  return match ? match[1].trim() : null
}

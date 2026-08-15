import type { User } from '@supabase/supabase-js'

/**
 * Admin allowlist driven by env vars. Two valid sources:
 *
 *   ADMIN_USER_EMAILS=alice@x.com,bob@x.com
 *   ADMIN_USER_IDS=uuid-1,uuid-2
 *
 * Either field can match. Matching is case-insensitive on email, exact on id.
 * The preferred source is the immutable, server-managed
 * `app_metadata.system_role = "admin"` claim. Environment allowlists are a
 * break-glass fallback. Empty / unset means "no admins" — the secure default.
 *
 * Lives in env (not the DB) so we can grant access without a migration and
 * without exposing an `is_admin` column to the browser via Supabase rows.
 */
function readList(envVar: string): Set<string> {
  const raw = process.env[envVar]
  if (!raw) return new Set()
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  )
}

let cachedEmails: Set<string> | null = null
let cachedIds: Set<string> | null = null

function adminEmails(): Set<string> {
  if (!cachedEmails) {
    cachedEmails = new Set([
      ...readList('ADMIN_USER_EMAILS'),
      ...readList('ADMIN_EMAILS'),
    ])
  }
  return cachedEmails
}

function adminIds(): Set<string> {
  if (!cachedIds) cachedIds = readList('ADMIN_USER_IDS')
  return cachedIds
}

type AdminCandidate = Pick<User, 'id'> & {
  email?: string | null
  app_metadata?: User['app_metadata']
}

export function isAdmin(user: AdminCandidate | null | undefined): boolean {
  if (!user) return false
  if (user.app_metadata?.system_role === 'admin') return true
  if (user.id && adminIds().has(user.id.toLowerCase())) return true
  if (user.email && adminEmails().has(user.email.toLowerCase())) return true
  return false
}

export function ssoProviderId(
  user: Pick<User, 'app_metadata'> | null | undefined,
): string | null {
  const value = user?.app_metadata?.sso_provider_id
  return typeof value === 'string' ? value : null
}

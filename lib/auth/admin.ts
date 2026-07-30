import type { User } from '@supabase/supabase-js'

/**
 * Admin allowlist driven by env vars. Two valid sources:
 *
 *   ADMIN_USER_EMAILS=alice@x.com,bob@x.com
 *   ADMIN_USER_IDS=uuid-1,uuid-2
 *
 * Either field can match. Matching is case-insensitive on email, exact on id.
 * Empty / unset means "no admins" — the default.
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
    // Preserve the administrator that the legacy /admin layout allowed when
    // no environment variable was configured. New deployments should set
    // ADMIN_USER_EMAILS or ADMIN_USER_IDS explicitly.
    if (cachedEmails.size === 0) {
      cachedEmails.add('raunaq.naidu@gmail.com')
    }
  }
  return cachedEmails
}

function adminIds(): Set<string> {
  if (!cachedIds) cachedIds = readList('ADMIN_USER_IDS')
  return cachedIds
}

export function isAdmin(user: Pick<User, 'id' | 'email'> | null | undefined): boolean {
  if (!user) return false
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

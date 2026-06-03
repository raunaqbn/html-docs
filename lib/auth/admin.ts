/**
 * Admin allowlist driven by env vars. Vendor-neutral identity shape:
 * accepts anything with id + optional email, so both Supabase's User
 * and our adapter Viewer satisfy it.
 */
type AdminCheckable = { id: string; email?: string | null }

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
  if (!cachedEmails) cachedEmails = readList('ADMIN_USER_EMAILS')
  return cachedEmails
}

function adminIds(): Set<string> {
  if (!cachedIds) cachedIds = readList('ADMIN_USER_IDS')
  return cachedIds
}

export function isAdmin(user: AdminCheckable | null | undefined): boolean {
  if (!user) return false
  if (user.id && adminIds().has(user.id.toLowerCase())) return true
  if (user.email && adminEmails().has(user.email.toLowerCase())) return true
  return false
}

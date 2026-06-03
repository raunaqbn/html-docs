/**
 * Public-build auth implementation: Supabase Auth via cookie session.
 *
 * This is the ONLY place outside of lib/supabase/* that may import
 * from @supabase/* for auth purposes. Pages/actions/routes call
 * `getViewer()` from `@/lib/auth` and never touch the SDK directly.
 *
 * On meta, the symmetric impl/meta module reads identity from
 * @nest/intern-auth's server-side helpers (no cookie round-trip;
 * identity is injected by proxy.ts at the X2P edge).
 */

import { createClient } from '@/lib/supabase/server'

import type { Viewer } from '../../types'

/** Pull display fields out of Supabase's loosely-typed user_metadata blob. */
function stringField(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.length > 0 ? value : null
}

export async function getViewer(): Promise<Viewer | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const meta = (user.user_metadata as Record<string, unknown> | null) ?? {}
  return {
    id: user.id,
    email: user.email ?? null,
    displayName: stringField(meta, 'display_name'),
    fullName: stringField(meta, 'full_name') ?? stringField(meta, 'name'),
  }
}

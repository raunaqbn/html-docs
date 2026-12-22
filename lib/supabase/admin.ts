import 'server-only'

import { createClient as createSupabaseClient } from '@supabase/supabase-js'

// A fresh checkout can prerender public pages with no database content.
// Partial configurations must still surface the missing credentials.
export function isUnconfiguredPreview() {
  return !process.env.SUPABASE_URL && !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
}

/**
 * Server-only Supabase client that uses the service-role key, which bypasses
 * RLS. Use this for the admin dashboard where we need to count and list rows
 * across every owner — not for anything that runs in user-controlled paths.
 *
 * Never import this from a Client Component or expose any value it returns
 * without further filtering. The service role key is in env (`SUPABASE_-
 * SERVICE_ROLE_KEY`) and must never be sent to the browser.
 */
export function createAdminClient(signal?: AbortSignal) {
  const url = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for admin client',
    )
  }
  return createSupabaseClient(url, serviceKey, {
    // Retain the runtime's pooled fetch and PostgREST idempotent retries.
    // A shared signal also bounds auth.getUser(), which bypasses PostgREST.
    global: signal ? {
      fetch: (input, init) => fetch(input, {
        ...init,
        signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal,
      }),
    } : undefined,
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

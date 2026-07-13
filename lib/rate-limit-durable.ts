/**
 * Durable, cross-instance rate limiter backed by Postgres (rate_limits.sql).
 *
 * The default limiter (lib/rate-limit.ts) is in-memory and per-serverless-
 * instance, so on Vercel each instance grants the full quota. Use this for
 * account-wide endpoints (the workspace search API) where the limit must hold
 * across instances. Fails OPEN (allows the request) on any error so a limiter
 * hiccup never hard-breaks search.
 *
 * Server-only.
 */

import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

export async function durableRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<{ ok: boolean }> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc('rate_limit_hit', {
      p_key: key,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    })
    if (error) {
      console.error('[rate-limit-durable] rpc error:', error.message)
      return { ok: true }
    }
    return { ok: data === true }
  } catch (e) {
    console.error('[rate-limit-durable] failed:', e)
    return { ok: true }
  }
}

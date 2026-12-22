/**
 * Minimal in-memory rate limiter for the v1 collaboration API.
 *
 * A fixed-window counter keyed per credential (an agent key hash or a
 * doc share token) and per access kind. In-memory is sufficient for a
 * single-instance deployment; a multi-instance deployment should back
 * this with Postgres or Upstash so the window is shared across instances.
 *
 * A plain module — no auth, no DB.
 */

const WINDOW_MS = 60_000
/** Requests allowed per credential per 60s window. */
const LIMITS: Record<'read' | 'write', number> = {
  read: 600,
  write: 60,
}

type Bucket = { count: number; windowStart: number }

const buckets = new Map<string, Bucket>()
let nextPrune = 0

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfter: number }

/**
 * Record one request against `credential` for the given access `kind`.
 * Returns `{ ok: false, retryAfter }` (seconds) once the window's limit
 * is exceeded.
 */
export function checkRateLimit(
  credential: string,
  kind: 'read' | 'write',
): RateLimitResult {
  const now = Date.now()
  const mapKey = `${kind}:${credential}`
  const bucket = buckets.get(mapKey)

  if (!bucket || now - bucket.windowStart >= WINDOW_MS) {
    buckets.set(mapKey, { count: 1, windowStart: now })
    return { ok: true }
  }

  if (bucket.count >= LIMITS[kind]) {
    const retryAfter = Math.ceil((bucket.windowStart + WINDOW_MS - now) / 1000)
    return { ok: false, retryAfter: Math.max(retryAfter, 1) }
  }

  bucket.count += 1
  return { ok: true }
}

/**
 * Opportunistically drop stale buckets so the map can't grow unbounded.
 * Cheap to call at the top of a request handler.
 */
export function pruneRateLimitBuckets(): void {
  const now = Date.now()
  if (buckets.size < 5000 || now < nextPrune) return
  nextPrune = now + 10_000
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart >= WINDOW_MS) buckets.delete(key)
  }
}

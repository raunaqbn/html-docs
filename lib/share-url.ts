/**
 * Canonical base URL for share / present links.
 *
 * Without this, share links inherit whatever URL the editor happens to be on.
 * That breaks when the editor is loaded from a deployment-specific Vercel
 * preview URL (`<project>-<hash>-<scope>.vercel.app`), because those hosts
 * are gated by Vercel's deployment protection and recipients hit an SSO
 * wall instead of the doc.
 *
 * Set `NEXT_PUBLIC_SHARE_BASE_URL` in your Vercel project's env vars to your
 * production domain (e.g. `https://www.html-docs.com`). When set, share /
 * present links always use it. When unset, we fall back to the current
 * origin so local dev (`http://localhost:3000`) keeps working out of the box.
 */
export function getShareBaseUrl(): string {
  const fromEnv = process.env.NEXT_PUBLIC_SHARE_BASE_URL?.trim()
  if (fromEnv) {
    // Strip a trailing slash so callers can append `/d/<id>` cleanly.
    return fromEnv.endsWith('/') ? fromEnv.slice(0, -1) : fromEnv
  }
  if (typeof window !== 'undefined') {
    return window.location.origin
  }
  return ''
}

/**
 * Public URL for a hosted page. Slug is assumed pre-validated (lowercase,
 * 3-60 chars, hyphenated). Returns just `/site/<slug>` if no base URL is
 * available — useful for SSR contexts where the absolute origin is unknown.
 */
export function getPublishedUrl(slug: string): string {
  const base = getShareBaseUrl()
  return base ? `${base}/site/${slug}` : `/site/${slug}`
}

/**
 * Clean short share link — `/s/<code>`. The `share_code` stands in for
 * the doc id + token pair, so this replaces the long
 * `/d/<uuid>?token=<token>` form. The code itself is the secret.
 */
export function getShortShareUrl(code: string): string {
  const base = getShareBaseUrl()
  return base ? `${base}/s/${code}` : `/s/${code}`
}

/**
 * Clean public player link for a completed HTML-authored video. The short
 * code resolves to the immutable render while keeping storage-provider URLs
 * out of links people paste into messages and documents.
 */
export function getVideoShareUrl(code: string): string {
  const base = getShareBaseUrl()
  return base ? `${base}/v/${code}` : `/v/${code}`
}

/**
 * Generate a fresh share code. 10 hex chars (~40 bits) — short enough
 * to paste comfortably, long enough that it can't be guessed or
 * enumerated. Collisions are enforced-unique at the DB level.
 */
export function generateShareCode(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 10)
}

/**
 * Curated demo doc — the canonical "see it in action" page that the
 * /learn route deep-links into. The doc is shared via unlisted-token
 * link so anyone (signed in or not) can view + comment without an
 * account. If the token rotates or the doc is deleted, swap these
 * constants.
 *
 * Kept here rather than as env vars so the demo is reproducible across
 * dev / preview / prod without per-environment config — the doc itself
 * lives in the prod database and is reachable from any base URL.
 */
export const DEMO_DOC_ID = 'b68531df-ef7b-4ef4-96a8-af014f6a913d'
export const DEMO_DOC_TOKEN = '2d256af0'

/**
 * Tips the demo doc knows how to react to. Each one routes to a small
 * coachmark + opens the relevant surface in the editor (e.g. opening
 * the comments panel for `comments`). Adding a new tip means handling
 * the value in document-viewer.tsx's tip-consumption effect.
 */
export type DemoTip = 'slash' | 'comments' | 'collab' | 'publish'

export function getDemoDocUrl(tip?: DemoTip): string {
  const base = getShareBaseUrl()
  let path = `/d/${DEMO_DOC_ID}?token=${DEMO_DOC_TOKEN}`
  if (tip) path += `&tip=${tip}`
  return base ? `${base}${path}` : path
}

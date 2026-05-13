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

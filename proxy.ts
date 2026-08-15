import { updateSession } from '@/lib/supabase/middleware'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Custom-domain routing for sites (docs.acme.com → /site/<slug>/…).
 *
 * When the Host header isn't one of our own hosts, look the domain up in
 * `sites` (verified domains only) and rewrite into the site's path
 * space. The lookup uses a narrow SECURITY DEFINER RPC with the public key;
 * the service-role credential never enters the edge middleware bundle. Results
 * are memoized per instance for a minute — domain→slug mappings change
 * rarely and a stale mapping self-heals on the next window.
 */

const DOMAIN_CACHE_TTL_MS = 60_000
const domainCache = new Map<string, { slug: string | null; at: number }>()

function isOwnHost(host: string): boolean {
  const h = host.toLowerCase().split(':')[0]
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.endsWith('.html-docs.com') ||
    h === 'html-docs.com' ||
    h.endsWith('.vercel.app')
  )
}

async function lookupCustomDomain(host: string): Promise<string | null> {
  const cached = domainCache.get(host)
  if (cached && Date.now() - cached.at < DOMAIN_CACHE_TTL_MS) return cached.slug

  let slug: string | null = null
  try {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (base && key) {
      const res = await fetch(
        `${base}/rest/v1/rpc/resolve_verified_site_slug`,
        {
          method: 'POST',
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_hostname: host }),
          // Middleware fetches must be quick; a miss just passes through.
          signal: AbortSignal.timeout(1500),
        },
      )
      if (res.ok) {
        const value = (await res.json()) as string | null
        slug = typeof value === 'string' ? value : null
      }
    }
  } catch {
    slug = null
  }
  domainCache.set(host, { slug, at: Date.now() })
  return slug
}

export async function proxy(request: NextRequest) {
  const host = request.headers.get('host') ?? ''

  if (host && !isOwnHost(host)) {
    const slug = await lookupCustomDomain(host.toLowerCase().split(':')[0])
    if (slug) {
      const url = request.nextUrl.clone()
      const path = url.pathname === '/' ? '' : url.pathname
      // API + asset paths pass through untouched so the site search box
      // and any same-origin fetches keep working on the custom domain.
      if (
        !url.pathname.startsWith('/api/') &&
        !url.pathname.startsWith('/_next/') &&
        !url.pathname.startsWith('/site/')
      ) {
        url.pathname = `/site/${slug}${path}`
        const headers = new Headers(request.headers)
        headers.set('x-hd-custom-domain', host.toLowerCase().split(':')[0])
        return NextResponse.rewrite(url, { request: { headers } })
      }
    }
  }

  return await updateSession(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}

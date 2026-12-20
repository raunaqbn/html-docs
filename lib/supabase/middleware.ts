import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

/**
 * Routes that need the full getUser() call (session refresh + auth check).
 * Everything else gets a fast pass-through — the page itself can call
 * getUser() if it needs auth, but we don't block TTFB for it.
 */
const AUTH_REQUIRED_PREFIXES = ['/documents', '/settings', '/chat', '/create', '/convert']

function needsAuth(pathname: string): boolean {
  // Homepage needs auth check for the redirect to /documents
  if (pathname === '/') return true
  return AUTH_REQUIRED_PREFIXES.some((p) => pathname.startsWith(p))
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const pathname = request.nextUrl.pathname

  // Public routes: skip the ~200ms getUser() call entirely.
  // Pages like /site/*, /artifacts, /learn, /agents, /developers
  // don't need auth to render. If they need the user on the client side,
  // the lazy AuthProvider handles it after hydration.
  if (!needsAuth(pathname)) {
    return supabaseResponse
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    // These public pages only use auth for personalization.
    if (pathname === '/' || pathname === '/create') return supabaseResponse
    return new NextResponse('Authentication unavailable. Configure Supabase to continue.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    })
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Authenticated users hitting the landing page → redirect to /documents
  if (pathname === '/' && user) {
    const url = request.nextUrl.clone()
    url.pathname = '/documents'
    return NextResponse.redirect(url)
  }

  // Protected routes - redirect to login if not authenticated
  if (pathname.startsWith('/settings') && !user) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    return NextResponse.redirect(url)
  }

  return supabaseResponse
}

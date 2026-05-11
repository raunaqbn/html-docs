import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')

  // Primary: `next` query param set by GoogleSignInButton / sign-up form.
  // Fallback: `auth_redirect` cookie — survives OAuth round-trips where
  // Supabase strips unknown query params from the redirect URL.
  let next = searchParams.get('next')
  if (!next) {
    const cookieStore = await cookies()
    const cookieRedirect = cookieStore.get('auth_redirect')?.value
    if (cookieRedirect) {
      next = decodeURIComponent(cookieRedirect)
    }
  }
  next = next || '/'

  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      const response = NextResponse.redirect(`${origin}${next}`)
      // Clear the cookie so it doesn't stick around for future sign-ins
      response.cookies.set('auth_redirect', '', { path: '/', maxAge: 0 })
      return response
    }
  }

  // Return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/auth/error`)
}

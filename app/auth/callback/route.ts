import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

/**
 * Claim pending collaborator invites: rows created before the invitee
 * had an account carry only the email. Every access check in the app
 * matches user_id, so link them the moment the account authenticates.
 * Best-effort — a failure here must never block login.
 */
async function linkPendingInvites(userId: string, email: string | undefined) {
  if (!email) return
  try {
    const admin = createAdminClient()
    await admin
      .from('document_collaborators')
      .update({ user_id: userId })
      .eq('email', email.toLowerCase())
      .is('user_id', null)
    await admin
      .from('folder_collaborators')
      .update({ user_id: userId })
      .eq('email', email.toLowerCase())
      .is('user_id', null)
    await admin
      .from('workspace_members')
      .update({
        user_id: userId,
      })
      .eq('email', email.toLowerCase())
      .is('user_id', null)
    await admin
      .from('workspace_members')
      .update({
        status: 'active',
        joined_at: new Date().toISOString(),
        suspended_at: null,
      })
      .eq('user_id', userId)
  } catch (e) {
    console.error('[auth/callback] invite linking failed:', e)
  }
}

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
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) {
      if (data.user) {
        await linkPendingInvites(data.user.id, data.user.email)
      }
      const response = NextResponse.redirect(`${origin}${next}`)
      // Clear the cookie so it doesn't stick around for future sign-ins
      response.cookies.set('auth_redirect', '', { path: '/', maxAge: 0 })
      return response
    }
  }

  // Return the user to an error page with instructions
  return NextResponse.redirect(`${origin}/auth/error`)
}

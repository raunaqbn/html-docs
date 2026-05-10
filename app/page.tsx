import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LandingPage } from '@/components/landing-page'

/**
 * Root route. Server-side check on the auth cookie:
 *
 *   • signed in → redirect to /documents (no flash, no client-side race)
 *   • anonymous → render the marketing landing page
 *
 * Previously this was a client component that did `router.push('/documents')`
 * inside a useEffect once auth-context resolved the session. That worked
 * most of the time but lost the race after Google OAuth in particular,
 * leaving the user on a blank `/` until they refreshed. Doing the check
 * on the server eliminates the gap entirely — by the time the browser
 * sees a response, the redirect is already in flight.
 */
export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user) {
    redirect('/documents')
  }

  return <LandingPage />
}

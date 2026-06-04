import { LandingPage } from '@/components/landing-page'

/**
 * Root route — renders the marketing landing page.
 *
 * Auth redirect is handled by middleware (authenticated users get
 * redirected to /documents before this page ever renders), so this
 * page is safe to cache as static/ISR. This eliminates the per-request
 * Supabase auth check that was forcing dynamic SSR on every visit.
 */

// Revalidate every 60 seconds — landing page content rarely changes,
// but ISR keeps it fresh enough if we update copy.
export const revalidate = 60

export default function HomePage() {
  return <LandingPage />
}

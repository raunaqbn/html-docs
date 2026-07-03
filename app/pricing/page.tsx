import { PricingContent } from '@/components/pricing/pricing-content'

export const metadata = {
  title: 'Pricing — HTML Docs',
  description:
    'Publish HTML from your command line — one command, a live URL in seconds. ' +
    'Start free, upgrade for custom domains, more pages, API access, and AI credits.',
  alternates: { canonical: '/pricing' },
}

// Static marketing page — no per-user DB reads. The auth-aware nav inside
// PricingContent uses useAuth (client). Same posture as /developers.
export const revalidate = 3600

/** Public pricing page — CLI publishing positioned as the flagship feature. */
export default function PricingPage() {
  return <PricingContent />
}

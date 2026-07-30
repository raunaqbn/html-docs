import { PricingContent } from '@/components/pricing/pricing-content'
import { TIERS } from '@/components/pricing/tiers'
import { JsonLd } from '@/components/seo/json-ld'
import { SITE_URL, createPageMetadata } from '@/lib/seo'

export const metadata = createPageMetadata({
  title: 'Pricing — HTML Docs',
  description:
    'Publish HTML from your command line — one command, a live URL in seconds. ' +
    'Start free, upgrade for custom domains, more pages, API access, and AI credits.',
  path: '/pricing',
  keywords: ['HTML hosting pricing', 'AI artifact hosting pricing'],
})

// Static marketing page — no per-user DB reads. The auth-aware nav inside
// PricingContent uses useAuth (client). Same posture as /developers.
export const revalidate = 3600

/** Public pricing page — CLI publishing positioned as the flagship feature. */
export default function PricingPage() {
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: 'HTML Docs',
          url: SITE_URL,
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web, macOS',
          offers: TIERS.filter((tier) => tier.monthly !== null).map((tier) => ({
            '@type': 'Offer',
            name: `${tier.name} plan`,
            price: String(tier.monthly),
            priceCurrency: 'USD',
            url: `${SITE_URL}/pricing`,
            availability: 'https://schema.org/InStock',
          })),
        }}
      />
      <PricingContent />
    </>
  )
}

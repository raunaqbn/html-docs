import { LandingPage } from '@/components/landing-page'
import { JsonLd } from '@/components/seo/json-ld'
import {
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
  createPageMetadata,
} from '@/lib/seo'

const LANDING_TITLE = 'HTML Docs — The Shared Drive for AI Artifacts'
const LANDING_DESCRIPTION =
  'Keep every AI-generated document, image, audio file, video, and webpage in one place. Edit together, comment, review versions, and share the same artifact with people and agents.'

export const metadata = createPageMetadata({
  title: LANDING_TITLE,
  description: LANDING_DESCRIPTION,
  path: '/',
  keywords: [
    'publish AI HTML',
    'share HTML artifact',
    'collaborative HTML editor',
  ],
})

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
  return (
    <>
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'Organization',
            '@id': `${SITE_URL}/#organization`,
            name: SITE_NAME,
            url: SITE_URL,
            logo: absoluteUrl('/icon.svg'),
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            '@id': `${SITE_URL}/#website`,
            url: SITE_URL,
            name: SITE_NAME,
            description: LANDING_DESCRIPTION,
            publisher: { '@id': `${SITE_URL}/#organization` },
            inLanguage: 'en-US',
          },
          {
            '@context': 'https://schema.org',
            '@type': 'SoftwareApplication',
            name: SITE_NAME,
            url: SITE_URL,
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web, macOS',
            description: LANDING_DESCRIPTION,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
              description: 'Free plan available',
            },
            featureList: [
              'Shared HTML artifact workspace',
              'Artifact drive',
              'Inline comments',
              'Real-time collaboration',
              'Version history',
              'Agent connectors and CLI',
            ],
          },
          {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: LANDING_TITLE,
            description: LANDING_DESCRIPTION,
            url: SITE_URL,
            isPartOf: { '@id': `${SITE_URL}/#website` },
            about: { '@type': 'Thing', name: 'AI-generated HTML collaboration' },
            inLanguage: 'en-US',
          },
        ]}
      />
      <LandingPage />
    </>
  )
}

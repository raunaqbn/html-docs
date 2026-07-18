import type { MetadataRoute } from 'next'
import { getShareBaseUrl } from '@/lib/share-url'

/**
 * Robots config. Hosted pages under /site/* are explicitly allowed and
 * discoverable; the editor / share-viewer routes (which expose UUIDs and
 * are not search-meaningful) are disallowed so crawlers don't index
 * private surfaces by accident.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = getShareBaseUrl() || 'https://html-docs.com'

  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/site/', '/llms.txt', '/api/og/', '/api/thumbnail/'],
        disallow: [
          '/admin/',
          '/api/',
          '/auth/',
          '/d/',
          '/p/',
          '/documents/',
          '/settings/',
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}

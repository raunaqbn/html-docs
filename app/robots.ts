import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/seo'

/**
 * Robots config. Hosted pages under /site/* are explicitly allowed and
 * discoverable; the editor / share-viewer routes (which expose UUIDs and
 * are not search-meaningful) are disallowed so crawlers don't index
 * private surfaces by accident.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/site/', '/llms.txt', '/api/og/', '/api/thumbnail/'],
        disallow: [
          '/admin/',
          '/api/',
          '/auth/',
          '/documents/',
          '/settings/',
          '/workspaces/',
          '/chat',
          '/videos/',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}

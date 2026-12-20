import type { Metadata } from 'next'

export const SITE_NAME = 'webdocs'
export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, '') ||
  (process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : 'https://www.html-docs.com')
export const DEFAULT_TITLE =
  'webdocs — Publish and Review AI-Generated HTML'
export const DEFAULT_DESCRIPTION =
  'Publish AI-generated HTML with one command, collect comments on the live page, and let your team or agent revise the same link.'
export const DEFAULT_OG_IMAGE = '/opengraph-image'

export const PRODUCT_KEYWORDS = [
  'share AI-generated HTML',
  'host AI-generated HTML',
  'publish HTML online',
  'HTML collaboration',
  'review HTML with comments',
  'Claude HTML hosting',
  'Codex HTML publishing',
  'AI artifact hosting',
]

interface PageMetadataInput {
  title: string
  description: string
  path: string
  keywords?: string[]
  type?: 'website' | 'article'
  noIndex?: boolean
}

/**
 * One source of truth for every public product page's canonical, social
 * preview, and crawler directives. Keeping this centralized prevents a
 * child route from accidentally inheriting the homepage URL or title.
 */
export function createPageMetadata({
  title,
  description,
  path,
  keywords = [],
  type = 'website',
  noIndex = false,
}: PageMetadataInput): Metadata {
  const canonicalPath = path === '/' ? '/' : `/${path.replace(/^\/|\/$/g, '')}`

  return {
    title,
    description,
    keywords: [...new Set([...keywords, ...PRODUCT_KEYWORDS])],
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      type,
      url: canonicalPath,
      siteName: SITE_NAME,
      locale: 'en_US',
      images: [
        {
          url: DEFAULT_OG_IMAGE,
          width: 1200,
          height: 630,
          alt: `${title} — ${SITE_NAME}`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE],
    },
    robots: noIndex
      ? { index: false, follow: false, noarchive: true }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            'max-image-preview': 'large',
            'max-snippet': -1,
            'max-video-preview': -1,
          },
        },
  }
}

export function absoluteUrl(path = '/'): string {
  return new URL(path, SITE_URL).toString()
}

const NON_SEARCH_SLUG_PARTS = /(?:^|-)(?:test|qa|e2e|debug|untitled)(?:-|$)/i

/**
 * Keep obvious QA artifacts out of search even if they were added to the
 * public feed under the older "shared_to_articles" meaning.
 */
export function isSearchQualitySlug(slug: string): boolean {
  return !NON_SEARCH_SLUG_PARTS.test(slug)
}

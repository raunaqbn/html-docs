import type { MetadataRoute } from 'next'
import { createAdminClient, isUnconfiguredPreview } from '@/lib/supabase/admin'
import { BLOG_ARTICLES } from '@/lib/blog'
import { SEO_GUIDES } from '@/lib/seo-guides'
import { SITE_URL, isSearchQualitySlug } from '@/lib/seo'

/**
 * Dynamic sitemap. Product/content pages are always discoverable. A
 * standalone user document enters the sitemap only after its owner enables
 * "List in Artifacts & search" (`shared_to_articles=true`). Publishing a
 * shareable URL alone is deliberately not interpreted as search intent.
 *
 * Uses the admin client because RLS could otherwise hide rows from the
 * anonymous Next build context.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL
  const contentUpdatedAt = new Date('2026-07-30')

  // Static high-value pages — landing + learn — surfaced first so
  // crawlers always pick them up regardless of how many published
  // user pages exist.
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/muse`,
      lastModified: new Date('2026-09-19'),
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: baseUrl,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 1,
    },
    {
      url: `${baseUrl}/learn`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/agents`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.95,
    },
    {
      url: `${baseUrl}/showcase`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.95,
    },
    {
      url: `${baseUrl}/developers`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    },
    ...([
      ['/pricing', 0.9],
      ['/create', 0.9],
      ['/convert', 0.85],
      ['/slides', 0.75],
      ['/artifacts', 0.85],
      ['/plugins', 0.95],
      ['/enterprise', 0.75],
      ['/courses/create', 0.7],
      ['/guides', 0.9],
      ['/security', 0.75],
      ['/data-privacy', 0.75],
    ] as const).map(([path, priority]) => ({
      url: `${baseUrl}${path}`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority,
    })),
    ...SEO_GUIDES.map((guide) => ({
      url: `${baseUrl}/guides/${guide.slug}`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
    {
      url: `${baseUrl}/guides/html-artifact-collaboration-checklist`,
      lastModified: new Date('2026-08-04'),
      changeFrequency: 'monthly' as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/guides/html-artifact-sharing-benchmark`,
      lastModified: new Date('2026-08-31'),
      changeFrequency: 'monthly' as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/guides/html-artifact-examples-pack`,
      lastModified: new Date('2026-08-31'),
      changeFrequency: 'monthly' as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/customers`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/customers/utkrusht`,
      lastModified: new Date('2026-07-29'),
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    },
    {
      url: `${baseUrl}/faq`,
      lastModified: contentUpdatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    },
    ...BLOG_ARTICLES.map((article) => ({
      url: `${baseUrl}/blog/${article.slug}`,
      lastModified: new Date(article.updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.75,
    })),
  ]

  if (isUnconfiguredPreview()) return staticEntries

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('published_slug, updated_at')
    .not('published_slug', 'is', null)
    .not('published_at', 'is', null)
    .eq('shared_to_articles', true)
    .is('site_id', null)
    .order('updated_at', { ascending: false })
    .limit(50_000)

  if (error || !data) return staticEntries

  type Row = { published_slug: string | null; updated_at: string | null }
  const publishedEntries: MetadataRoute.Sitemap = (data as Row[])
    .filter(
      (d): d is { published_slug: string; updated_at: string | null } =>
        !!d.published_slug && isSearchQualitySlug(d.published_slug),
    )
    .map((d) => ({
      url: `${baseUrl}/site/${d.published_slug}`,
      lastModified: d.updated_at ? new Date(d.updated_at) : contentUpdatedAt,
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }))

  // Multi-page sites: index + every page of PUBLIC published sites.
  // Private (wiki-mode) sites are noindex and never listed. Fails open
  // to no entries if the sites migration hasn't been applied yet.
  let siteEntries: MetadataRoute.Sitemap = []
  let courseEntries: MetadataRoute.Sitemap = []
  try {
    const [{ data: sites }, { data: courses }] = await Promise.all([
      admin
        .from('sites')
        .select('id, slug, updated_at')
        .eq('access', 'public')
        .not('published_at', 'is', null),
      admin
        .from('courses')
        .select('share_code, updated_at')
        .eq('status', 'published')
        .eq('visibility', 'public')
        .not('published_at', 'is', null)
        .limit(50_000),
    ])
    courseEntries = ((courses ?? []) as Array<{
      share_code: string
      updated_at: string | null
    }>).map((course) => ({
      url: `${baseUrl}/c/${course.share_code}`,
      lastModified: course.updated_at
        ? new Date(course.updated_at)
        : contentUpdatedAt,
      changeFrequency: 'monthly' as const,
      priority: 0.7,
    }))
    if (sites && sites.length > 0) {
      const { data: pages } = await admin
        .from('documents')
        .select('site_id, page_slug, updated_at')
        .in('site_id', sites.map((s: { id: string }) => s.id))
        .not('page_slug', 'is', null)
        .limit(50_000)
      const siteById = new Map(
        (sites as Array<{ id: string; slug: string; updated_at: string | null }>).map(
          (s) => [s.id, s],
        ),
      )
      siteEntries = [
        ...(sites as Array<{ slug: string; updated_at: string | null }>).map((s) => ({
          url: `${baseUrl}/site/${s.slug}`,
          lastModified: s.updated_at ? new Date(s.updated_at) : contentUpdatedAt,
          changeFrequency: 'weekly' as const,
          priority: 0.8,
        })),
        ...((pages ?? []) as Array<{
          site_id: string
          page_slug: string
          updated_at: string | null
        }>)
          .filter((p) => siteById.has(p.site_id))
          .map((p) => ({
            url: `${baseUrl}/site/${siteById.get(p.site_id)!.slug}/${p.page_slug}`,
            lastModified: p.updated_at ? new Date(p.updated_at) : contentUpdatedAt,
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          })),
      ]
    }
  } catch (e) {
    console.error('[sitemap] sites entries skipped:', e)
  }

  const entries = [
    ...staticEntries,
    ...siteEntries,
    ...courseEntries,
    ...publishedEntries,
  ]
  return [...new Map(entries.map((entry) => [entry.url, entry])).values()]
}

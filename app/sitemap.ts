import type { MetadataRoute } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { getShareBaseUrl } from '@/lib/share-url'
import { BLOG_ARTICLES } from '@/lib/blog'

/**
 * Dynamic sitemap. Lists every published doc (published_at IS NOT NULL)
 * so search engines can discover hosted pages without us having to ping
 * them on each publish. Visibility is intentionally NOT a filter — a doc
 * can be visibility=private and still publish at /site/<slug>; the slug
 * is the public knowledge in that case.
 *
 * Uses the admin client because RLS could otherwise hide rows from the
 * anonymous Next build context.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getShareBaseUrl() || 'https://html-docs.com'

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('published_slug, updated_at')
    .not('published_slug', 'is', null)
    .not('published_at', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(50_000)

  // Static high-value pages — landing + learn — surfaced first so
  // crawlers always pick them up regardless of how many published
  // user pages exist.
  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 1,
    },
    {
      url: `${baseUrl}/learn`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/agents`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.95,
    },
    {
      url: `${baseUrl}/showcase`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.95,
    },
    {
      url: `${baseUrl}/developers`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.85,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.9,
    },
    {
      url: `${baseUrl}/customers`,
      lastModified: new Date(),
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
      lastModified: new Date(),
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    },
    ...BLOG_ARTICLES.map((article) => ({
      url: `${baseUrl}/blog/${article.slug}`,
      lastModified: new Date(article.updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.75,
    })),
    {
      url: `${baseUrl}/llms.txt`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    },
  ]

  if (error || !data) return staticEntries

  type Row = { published_slug: string | null; updated_at: string | null }
  const publishedEntries: MetadataRoute.Sitemap = (data as Row[])
    .filter((d): d is { published_slug: string; updated_at: string | null } => !!d.published_slug)
    .map((d) => ({
      url: `${baseUrl}/site/${d.published_slug}`,
      lastModified: d.updated_at ? new Date(d.updated_at) : new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }))

  // Multi-page sites: index + every page of PUBLIC published sites.
  // Private (wiki-mode) sites are noindex and never listed. Fails open
  // to no entries if the sites migration hasn't been applied yet.
  let siteEntries: MetadataRoute.Sitemap = []
  try {
    const { data: sites } = await admin
      .from('sites')
      .select('id, slug, updated_at')
      .eq('access', 'public')
      .not('published_at', 'is', null)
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
          lastModified: s.updated_at ? new Date(s.updated_at) : new Date(),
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
            lastModified: p.updated_at ? new Date(p.updated_at) : new Date(),
            changeFrequency: 'weekly' as const,
            priority: 0.7,
          })),
      ]
    }
  } catch (e) {
    console.error('[sitemap] sites entries skipped:', e)
  }

  return [...staticEntries, ...siteEntries, ...publishedEntries]
}

import type { MetadataRoute } from 'next'
import { createAdminClient } from '@/lib/supabase/admin'
import { getShareBaseUrl } from '@/lib/share-url'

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

  return [...staticEntries, ...publishedEntries]
}

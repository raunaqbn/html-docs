import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml, getPublishedPdfUrl } from '@/lib/actions/documents'
import { folderRoleForUser } from '@/lib/access/folder-access'
import {
  getSiteBySlugOps,
  getSitePageNavOps,
  type Site,
} from '@/lib/site-ops'
import { buildSiteChrome, injectSiteChrome } from '@/lib/site-chrome'
import {
  buildPdfViewerPage,
  injectOpenGraphTags,
  injectViewTracker,
  notFoundPage,
  withPrintHelpers,
} from '@/lib/site-render'

/**
 * Hosted-page route — serves published content at:
 *
 *   /site/<slug>              a standalone published document (legacy,
 *                             behavior preserved) — or a site's index
 *                             page when <slug> is a site
 *   /site/<site>/<page>       one page of a published multi-page site
 *
 * Standalone docs resolve first (documents.published_slug predates
 * sites and wins ties; the shared-namespace triggers in sites.sql
 * prevent new ties from forming).
 *
 * Site pages get the shared chrome (nav sidebar, search, prev/next)
 * injected into the rendered HTML — the same string-injection seam the
 * OG tags and view tracker use.
 *
 * Caching:
 *   public sites / standalone docs → public, max-age=60, SWR 1d (edge)
 *   private sites (wiki mode)      → private, no-store + noindex —
 *                                    NEVER the public header (a cached
 *                                    private page would leak at the CDN)
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string[] }> },
) {
  const { slug: segments } = await params
  const url = new URL(request.url)

  if (!segments || segments.length === 0 || segments.length > 2) {
    return html404()
  }

  const admin = createAdminClient()
  const [first, second] = segments

  // ── One segment: standalone published doc (existing behavior) ──────
  if (segments.length === 1) {
    const { data: doc, error } = await admin
      .from('documents')
      .select('id, title, published_at, type, pdf_storage_path')
      .eq('published_slug', first)
      .maybeSingle()

    if (!error && doc && doc.published_at) {
      return serveStandaloneDoc(doc, first, url)
    }

    // Fall through: is it a site? Serve its index page.
    const site = await safeGetSite(first)
    if (!site || !site.published_at) return html404()
    return serveSitePage(site, null, url)
  }

  // ── Two segments: site page ─────────────────────────────────────────
  const site = await safeGetSite(first)
  if (!site || !site.published_at) return html404()
  return serveSitePage(site, second, url)
}

/**
 * Site lookup that fails open to "no site" when the sites table hasn't
 * been migrated yet — a bare 404 beats a 500 on every legacy slug typo.
 */
async function safeGetSite(slug: string): Promise<Site | null> {
  try {
    return await getSiteBySlugOps(createAdminClient(), slug)
  } catch (e) {
    console.error('[site-route] site lookup failed:', e)
    return null
  }
}

// ── Standalone doc (legacy path, unchanged semantics) ─────────────────

async function serveStandaloneDoc(
  doc: {
    id: string
    title: string | null
    type: string | null
    pdf_storage_path: string | null
  },
  slug: string,
  url: URL,
) {
  if (doc.type === 'pdf' && doc.pdf_storage_path) {
    const pdfUrl = await getPublishedPdfUrl(doc.pdf_storage_path)
    if (!pdfUrl) return html404()
    const pdfViewerHtml = buildPdfViewerPage(doc.title || 'PDF Document', pdfUrl, slug, url)
    return new Response(pdfViewerHtml, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=60, stale-while-revalidate=86400',
        'X-Robots-Tag': 'index, follow',
      },
    })
  }

  const html = await getRenderedHtml(doc.id)
  if (!html) return html404()

  const pagePath = `/site/${encodeURIComponent(slug)}`
  const isPrint = url.searchParams.get('print') === '1'
  const skipTracker = isPrint || url.searchParams.get('notrack') === '1'
  const withOg = injectOpenGraphTags(html, pagePath, slug, doc.title || 'Untitled Document', url)
  const withTracker = skipTracker ? withOg : injectViewTracker(withOg, pagePath)
  const responseHtml = isPrint ? withPrintHelpers(html) : withTracker

  return new Response(responseHtml, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=86400',
      'X-Robots-Tag': 'index, follow',
    },
  })
}

// ── Site page serving (index when pageSlug is null) ──────────────────

async function serveSitePage(site: Site, pageSlug: string | null, url: URL) {
  const admin = createAdminClient()

  // Private wiki: gate on the folder-permission cascade. Session
  // cookies are available here (middleware refreshes them on /site/*).
  const isPrivate = site.access === 'private'
  if (isPrivate) {
    const userClient = await createClient()
    const {
      data: { user },
    } = await userClient.auth.getUser()
    const role = user
      ? await folderRoleForUser(admin, {
          userId: user.id,
          email: user.email,
          folderId: site.folder_id,
        })
      : null
    if (!role) {
      const nextPath = url.pathname + url.search
      return Response.redirect(
        new URL(`/auth/login?redirect=${encodeURIComponent(nextPath)}`, url.origin),
        302,
      )
    }
  }

  // Resolve the page: explicit slug, else the index page, else the
  // first page by position.
  const baseSelect = 'id, title, page_slug, type, pdf_storage_path'
  let page:
    | {
        id: string
        title: string | null
        page_slug: string | null
        type: string | null
        pdf_storage_path: string | null
      }
    | null = null
  if (pageSlug) {
    const { data } = await admin
      .from('documents')
      .select(baseSelect)
      .eq('site_id', site.id)
      .eq('page_slug', pageSlug)
      .maybeSingle()
    page = data
  } else if (site.index_document_id) {
    const { data } = await admin
      .from('documents')
      .select(baseSelect)
      .eq('site_id', site.id)
      .eq('id', site.index_document_id)
      .maybeSingle()
    page = data
  }
  if (!page && !pageSlug) {
    const { data } = await admin
      .from('documents')
      .select(baseSelect)
      .eq('site_id', site.id)
      .not('page_slug', 'is', null)
      .order('page_position', { ascending: true })
      .limit(1)
      .maybeSingle()
    page = data
  }

  if (!page) return html404()

  const html = await getRenderedHtml(page.id)
  if (!html) return html404()

  const effectivePageSlug = page.page_slug ?? ''
  const pagePath = pageSlug
    ? `/site/${encodeURIComponent(site.slug)}/${encodeURIComponent(pageSlug)}`
    : `/site/${encodeURIComponent(site.slug)}`

  const isPrint = url.searchParams.get('print') === '1'
  const skipTracker = isPrint || url.searchParams.get('notrack') === '1'

  let out = injectOpenGraphTags(
    html,
    pagePath,
    site.slug,
    page.title ? `${page.title} — ${site.name}` : site.name,
    url,
  )

  if (!isPrint) {
    const nav = await getSitePageNavOps(admin, site)
    const chrome = buildSiteChrome({
      siteSlug: site.slug,
      siteName: site.name,
      access: site.access,
      theme: site.theme ?? {},
      pages: nav,
      currentPageSlug: pageSlug ?? effectivePageSlug,
    })
    out = injectSiteChrome(out, chrome)
  }

  // Private pages never get the public tracker — a wiki's read pattern
  // is not page_views marketing data.
  if (!skipTracker && !isPrivate) out = injectViewTracker(out, pagePath)
  if (isPrint) out = withPrintHelpers(out)

  return new Response(out, {
    headers: isPrivate
      ? {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        }
      : {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=86400',
          'X-Robots-Tag': 'index, follow',
        },
  })
}

function html404(): Response {
  return new Response(notFoundPage(), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
    status: 404,
  })
}

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { publicResponse } from '@/lib/public-response'
import { readPages } from '@/lib/db-pages'
import { renderDocumentHtml } from '@/lib/render-document'
import { getPublishedPdfUrl } from '@/lib/actions/documents'
import { folderRoleForUser } from '@/lib/access/folder-access'
import {
  getSiteBySlugOps,
  getSitePageNavOps,
  type Site,
} from '@/lib/site-ops'
import { buildSiteChrome, injectSiteChrome } from '@/lib/site-chrome'
import { isSearchQualitySlug } from '@/lib/seo'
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
 *   public sites / standalone docs → validate on every request (ETag)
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
      .select('id, title, published_at, html_content, editor_engine, type, pdf_storage_path, shared_to_articles')
      .eq('published_slug', first)
      .maybeSingle()

    if (!error && doc && doc.published_at) {
      return serveStandaloneDoc(doc, first, url, request, admin)
    }

    // Fall through: is it a site? Serve its index page.
    const site = await safeGetSite(first)
    if (!site || !site.published_at) return html404()
    return serveSitePage(site, null, url, request)
  }

  // ── Two segments: site page ─────────────────────────────────────────
  const site = await safeGetSite(first)
  if (!site || !site.published_at) return html404()

  // Per-site sitemap + robots (also what a custom domain's /sitemap.xml
  // and /robots.txt rewrite to via middleware).
  if (second === 'sitemap.xml') return serveSiteSitemap(site, url, request)
  if (second === 'robots.txt') return serveSiteRobots(site, url, request)

  return serveSitePage(site, second, url, request)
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
    html_content: string
    editor_engine: string | null
    shared_to_articles: boolean | null
  },
  slug: string,
  url: URL,
  request: Request,
  admin: ReturnType<typeof createAdminClient>,
) {
  const isPrint = url.searchParams.get('print') === '1'
  const indexable =
    !!doc.shared_to_articles && isSearchQualitySlug(slug) && !isPrint

  if (doc.type === 'pdf' && doc.pdf_storage_path) {
    const pdfUrl = await getPublishedPdfUrl(doc.pdf_storage_path)
    if (!pdfUrl) return html404()
    const pdfViewerHtml = buildPdfViewerPage(
      doc.title || 'PDF Document',
      pdfUrl,
      slug,
      url,
      { indexable },
    )
    return publicResponse(request, pdfViewerHtml, {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Robots-Tag': indexable
        ? 'index, follow, max-image-preview:large'
        : 'noindex, nofollow, noarchive',
    })
  }

  const html = await renderDocumentHtml(admin, doc.id, doc)
  if (!html) return html404()

  const pagePath = `/site/${encodeURIComponent(slug)}`
  const skipTracker = isPrint || url.searchParams.get('notrack') === '1'
  const withOg = injectOpenGraphTags(
    html,
    pagePath,
    slug,
    doc.title || 'Untitled Document',
    url,
    { indexable },
  )
  const withTracker = skipTracker ? withOg : injectViewTracker(withOg, pagePath)
  const responseHtml = isPrint ? withPrintHelpers(withOg) : withTracker

  return publicResponse(request, responseHtml, {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Robots-Tag': indexable
      ? 'index, follow, max-image-preview:large'
      : 'noindex, nofollow, noarchive',
  })
}

// ── Site page serving (index when pageSlug is null) ──────────────────

async function serveSitePage(
  site: Site,
  pageSlug: string | null,
  url: URL,
  request: Request,
) {
  // Served via a verified custom domain? Middleware stamps the original
  // host; links + canonical URLs become root-relative there.
  const customDomain = request.headers.get('x-hd-custom-domain')
  const basePath = customDomain ? '' : `/site/${encodeURIComponent(site.slug)}`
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
  const baseSelect = 'id, title, page_slug, type, editor_engine, html_content'
  let page:
    | {
        id: string
        title: string | null
        page_slug: string | null
        type: string | null
        editor_engine: string | null
        html_content: string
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
      .not('page_slug', 'is', null)
      .maybeSingle()
    page = data
  }
  if (!page && !pageSlug) {
    const { data } = await admin
      .from('documents')
      .select(baseSelect)
      .eq('site_id', site.id)
      .not('page_slug', 'is', null)
      .order('page_position').order('id')
      .limit(1)
      .maybeSingle()
    page = data
  }

  if (!page) return html404()

  const isPrint = url.searchParams.get('print') === '1'
  const needsNav = !isPrint && site.theme?.chrome !== 'none'
  const [html, nav] = await Promise.all([
    renderDocumentHtml(admin, page.id, page),
    needsNav ? getSitePageNavOps(admin, site) : [],
  ])
  if (!html) return html404()

  const effectivePageSlug = page.page_slug ?? ''
  const pagePath = pageSlug
    ? `${basePath}/${encodeURIComponent(pageSlug)}`
    : basePath || '/'

  const skipTracker = isPrint || url.searchParams.get('notrack') === '1'

  let out = injectOpenGraphTags(
    html,
    pagePath,
    site.slug,
    page.title ? `${page.title} — ${site.name}` : site.name,
    url,
    { indexable: !isPrivate && !isPrint },
  )

  if (needsNav) {
    const chrome = buildSiteChrome({
      siteSlug: site.slug,
      siteName: site.name,
      access: site.access,
      theme: site.theme ?? {},
      pages: nav,
      currentPageSlug: pageSlug ?? effectivePageSlug,
      basePath,
    })
    out = injectSiteChrome(out, chrome)
  }

  // Private pages never get the public tracker — a wiki's read pattern
  // is not page_views marketing data.
  if (!skipTracker && !isPrivate) out = injectViewTracker(out, pagePath)
  if (isPrint) out = withPrintHelpers(out)

  const headers = { 'Content-Type': 'text/html; charset=utf-8' }
  if (isPrivate) {
    return new Response(out, {
      headers: { ...headers, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' },
    })
  }
  return publicResponse(request, out, { ...headers, 'X-Robots-Tag': 'index, follow' })
}

// ── Per-site sitemap + robots ─────────────────────────────────────────

async function serveSiteSitemap(site: Site, url: URL, request: Request) {
  if (site.access === 'private') {
    return new Response('Not found', { status: 404 })
  }
  const admin = createAdminClient()
  const customDomain = request.headers.get('x-hd-custom-domain')
  const origin = customDomain ? `https://${customDomain}` : url.origin
  const basePath = customDomain ? '' : `/site/${encodeURIComponent(site.slug)}`

  const pages = await readPages((from, to) => admin
    .from('documents')
    .select('page_slug')
    .eq('site_id', site.id)
    .not('page_slug', 'is', null)
    .is('parent_document_id', null)
    .order('page_position').order('id').range(from, to))

  const urls = [
    `${origin}${basePath || '/'}`,
    ...pages.map(
      (p) => `${origin}${basePath}/${encodeURIComponent(p.page_slug)}`,
    ),
  ]
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>`
  return publicResponse(request, body, {
    'Content-Type': 'application/xml; charset=utf-8',
  })
}

async function serveSiteRobots(site: Site, url: URL, request: Request) {
  const customDomain = request.headers.get('x-hd-custom-domain')
  const origin = customDomain ? `https://${customDomain}` : url.origin
  const basePath = customDomain ? '' : `/site/${encodeURIComponent(site.slug)}`
  const body =
    site.access === 'private'
      ? 'User-agent: *\nDisallow: /\n'
      : `User-agent: *\nAllow: /\nSitemap: ${origin}${basePath}/sitemap.xml\n`
  return publicResponse(request, body, {
    'Content-Type': 'text/plain; charset=utf-8',
  })
}

function html404(): Response {
  return new Response(notFoundPage(), {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
    status: 404,
  })
}

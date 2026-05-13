import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'

/**
 * Hosted-page route — serves a published doc as a standalone HTML page at
 * /site/<slug>. The slug → document_id mapping lives in
 * documents.published_slug (unique partial index). A doc is "live" iff
 * published_at IS NOT NULL; nulling either column takes the page down.
 *
 * Independent of the visibility column. A doc can be visibility=private
 * (so /d/<id> stays gated) and still publish at a slug — the slug IS
 * the public knowledge in that case. See scripts/sql/documents_publish.sql
 * for the rationale.
 *
 * Cached at the edge: max-age 60s + stale-while-revalidate 1d. Edits in
 * the editor call revalidatePath('/site/<slug>') so a fresh visitor sees
 * the new content within one request rather than waiting out the SWR
 * window.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params
  const url = new URL(request.url)

  // Always use admin client — published pages are public by definition,
  // and we don't want any RLS surprise to 404 a live page for a logged-out
  // visitor. The slug uniqueness guarantee comes from the DB index.
  const admin = createAdminClient()
  const { data: doc, error } = await admin
    .from('documents')
    .select('id, published_at')
    .eq('published_slug', slug)
    .maybeSingle()

  if (error || !doc || !doc.published_at) {
    return new Response(notFoundPage(), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      status: 404,
    })
  }

  const html = await getRenderedHtml(doc.id)
  if (!html) {
    return new Response(notFoundPage(), {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
      status: 404,
    })
  }

  // ?print=1 — same print-to-PDF helper as /p/[id]: inject color-print
  // CSS + auto-trigger the print dialog so visitors can grab a PDF in
  // one click.
  const isPrint = url.searchParams.get('print') === '1'
  // Inject a tiny tracker so visits land in page_views. The hosted page
  // is raw HTML from a route handler — the React PageViewTracker in the
  // app layout never runs here, so without this script publishers would
  // see "0 views" forever. Skip in print mode (PDF generation isn't a
  // human visit). Also skip when explicitly requested via ?notrack=1
  // for owner-side previews.
  const skipTracker = isPrint || url.searchParams.get('notrack') === '1'
  const withTracker = skipTracker ? html : injectViewTracker(html, slug)
  const responseHtml = isPrint ? withPrintHelpers(html) : withTracker

  return new Response(responseHtml, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=86400',
      'X-Robots-Tag': 'index, follow',
    },
  })
}

function notFoundPage(): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found — HTML Docs</title></head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;background:#faf9f5;color:#1a1915">
<header style="border-bottom:1px solid rgba(26,25,21,0.10)">
  <div style="max-width:72rem;margin:0 auto;padding:1rem 2rem;display:flex;align-items:center;gap:0.5rem">
    <a href="/" style="display:flex;align-items:center;gap:0.5rem;text-decoration:none;color:#1a1915">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#c96442" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
      <span style="font-weight:600;font-size:0.95rem">HTML Docs</span>
    </a>
  </div>
</header>
<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:2rem">
  <div style="text-align:center">
    <h1 style="font-size:1.5rem;font-weight:600;margin:0 0 0.5rem">Page not found</h1>
    <p style="color:#7a7770;font-size:0.95rem;margin:0">This page is unpublished or doesn't exist.</p>
    <div style="margin-top:1.5rem"><a href="/" style="color:#c96442;font-size:0.875rem;text-decoration:none">Go to HTML Docs</a></div>
  </div>
</div>
</body></html>`
}

/**
 * Inject the same visitor-id + POST-/api/track logic the React
 * PageViewTracker uses, but as a tiny inline script. Keeps the same
 * `html-docs-visitor-id` localStorage key so owners viewing both the
 * editor and the live page count as one visitor instead of two.
 *
 * Fired on a microtask after parse so the script never blocks render.
 * `keepalive: true` means a fast bounce still gets recorded.
 */
function injectViewTracker(html: string, slug: string): string {
  const safePath = `/site/${encodeURIComponent(slug)}`
  const tracker = `
<script>
(function(){
  try {
    var KEY = 'html-docs-visitor-id';
    var id = localStorage.getItem(KEY);
    if (!id) {
      id = (crypto && crypto.randomUUID) ? crypto.randomUUID()
        : ('v-' + Math.random().toString(36).slice(2) + '-' + Date.now());
      localStorage.setItem(KEY, id);
    }
    setTimeout(function(){
      fetch(${JSON.stringify('/api/track')}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: ${JSON.stringify(safePath)}, visitor_id: id }),
        keepalive: true,
      }).catch(function(){});
    }, 0);
  } catch (e) { /* tracker is best-effort */ }
})();
<\/script>
`
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${tracker}</body>`)
  }
  return html + tracker
}

function withPrintHelpers(html: string): string {
  const printStyle = `
<style>
  @media print {
    @page { size: auto; margin: 0.4in; }
    html, body {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    h1, h2, h3, table, figure, pre, blockquote { break-inside: avoid; }
    h1, h2, h3, h4 { break-after: avoid-page; }
  }
</style>
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { window.print(); }, 200);
  });
<\/script>
`
  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, `${printStyle}</head>`)
  }
  return printStyle + html
}

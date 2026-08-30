import { OG_IMAGE_VERSION } from '@/lib/og/constants'

/**
 * Shared rendering helpers for published pages — used by the
 * /site/[...slug] route handler for both standalone documents and
 * site pages. Extracted from the original app/site/[slug]/route.ts
 * so the catch-all route stays readable and Phase-4 custom-domain
 * serving can reuse the same pipeline.
 *
 * Everything here operates on raw HTML strings via targeted regex
 * injection — the same proven seam the OG tags and view tracker have
 * always used (published pages are arbitrary user HTML, not React).
 */

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Pull a ~160-char description from the visible text of the HTML body.
 */
export function extractDescription(html: string, title: string): string {
  let text = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
  text = text.replace(/<[^>]+>/g, ' ')
  text = text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
  text = text.replace(/\s+/g, ' ').trim()

  if (text.length < 10) {
    return `${title} — Published on HTML Docs`
  }
  if (text.length <= 160) return text
  const trimmed = text.slice(0, 160)
  const lastSpace = trimmed.lastIndexOf(' ')
  return (lastSpace > 100 ? trimmed.slice(0, lastSpace) : trimmed) + '…'
}

/**
 * Inject Open Graph + Twitter Card meta tags into the HTML <head>.
 *
 * `pagePath` is the canonical path for the page (e.g. "/site/my-doc" or
 * "/site/acme-docs/getting-started"); `ogSlug` is the first path segment
 * used by the /api/og/site/<slug> card generator.
 */
export function injectOpenGraphTags(
  html: string,
  pagePath: string,
  ogSlug: string,
  title: string,
  requestUrl: URL,
  options: { indexable?: boolean } = {},
): string {
  const indexable = options.indexable ?? true
  const origin = requestUrl.origin
  const canonicalUrl = `${origin}${pagePath}`
  const ogImageUrl =
    `${origin}/api/og/site/${encodeURIComponent(ogSlug)}?v=${OG_IMAGE_VERSION}`

  const description = extractDescription(html, title)
  const safeTitle = escapeHtml(title)
  const safeDesc = escapeHtml(description)
  const robots = indexable
    ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
    : 'noindex, nofollow, noarchive'
  const structuredData = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    description,
    mainEntityOfPage: canonicalUrl,
    url: canonicalUrl,
    publisher: {
      '@type': 'Organization',
      name: 'HTML Docs',
      url: origin,
    },
    inLanguage: 'en-US',
  }).replace(/</g, '\\u003c')

  const ogTags = `
    <title>${safeTitle}</title>
    <link rel="canonical" href="${canonicalUrl}" />
    <meta name="robots" content="${robots}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:site_name" content="HTML Docs" />
    <meta property="og:image" content="${ogImageUrl}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${safeTitle} — HTML Docs" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${ogImageUrl}" />
    <meta name="twitter:image:alt" content="${safeTitle} — HTML Docs" />
    <meta name="description" content="${safeDesc}" />
    <script type="application/ld+json">${structuredData}<\/script>
  `

  // User-authored HTML may already contain metadata. Replace the fields we
  // own so crawlers see one canonical, one description, and one social card.
  let normalized = html
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, '')
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bname=["'](?:description|robots|twitter:[^"']+)["'][^>]*>/gi, '')
    .replace(/<meta\b[^>]*\bproperty=["']og:[^"']+["'][^>]*>/gi, '')

  if (/<head[^>]*>/i.test(normalized)) {
    return normalized.replace(/<head([^>]*)>/i, `<head$1>${ogTags}`)
  }
  if (/<html[^>]*>/i.test(normalized)) {
    return normalized.replace(/<html([^>]*)>/i, `<html$1><head>${ogTags}</head>`)
  }
  return `<head>${ogTags}</head>\n${normalized}`
}

/**
 * Inject the visitor-id + POST-/api/track inline script (the React
 * PageViewTracker never runs on raw published HTML).
 */
export function injectViewTracker(html: string, pagePath: string): string {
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
        body: JSON.stringify({ path: ${JSON.stringify(pagePath)}, visitor_id: id }),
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

export function withPrintHelpers(html: string): string {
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

export function notFoundPage(): string {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found — HTML Docs</title></head>
<body style="margin:0;min-height:100vh;display:flex;flex-direction:column;font-family:system-ui,-apple-system,sans-serif;background:#fafaf7;color:#151513">
<header style="border-bottom:1px solid rgba(21,21,19,0.10)">
  <div style="max-width:72rem;margin:0 auto;padding:1rem 2rem;display:flex;align-items:center;gap:0.5rem">
    <a href="/" style="display:flex;align-items:center;gap:0.5rem;text-decoration:none;color:#151513">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#151513" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/></svg>
      <span style="font-weight:600;font-size:0.95rem">HTML Docs</span>
    </a>
  </div>
</header>
<div style="flex:1;display:flex;align-items:center;justify-content:center;padding:2rem">
  <div style="text-align:center">
    <h1 style="font-size:1.5rem;font-weight:600;margin:0 0 0.5rem">Page not found</h1>
    <p style="color:#7c7b72;font-size:0.95rem;margin:0">This page is unpublished or doesn't exist.</p>
    <div style="margin-top:1.5rem"><a href="/" style="color:#151513;font-size:0.875rem;text-decoration:underline">Go to HTML Docs</a></div>
  </div>
</div>
</body></html>`
}

/**
 * Build a standalone HTML page that embeds a PDF viewer using pdfjs.
 * Used for published PDF documents at /site/<slug>.
 */
export function buildPdfViewerPage(
  title: string,
  pdfUrl: string,
  slug: string,
  requestUrl: URL,
  options: { indexable?: boolean } = {},
): string {
  const safeTitle = escapeHtml(title)
  const origin = requestUrl.origin
  const canonicalUrl = `${origin}/site/${encodeURIComponent(slug)}`
  const ogImageUrl =
    `${origin}/api/og/site/${encodeURIComponent(slug)}?v=${OG_IMAGE_VERSION}`
  const description = `${title} — a PDF published with HTML Docs.`
  const robots = options.indexable
    ? 'index, follow, max-image-preview:large'
    : 'noindex, nofollow, noarchive'
  const structuredData = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'DigitalDocument',
    name: title,
    description,
    url: canonicalUrl,
    encodingFormat: 'application/pdf',
    publisher: { '@type': 'Organization', name: 'HTML Docs' },
  }).replace(/</g, '\\u003c')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle} — HTML Docs</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="robots" content="${robots}" />
  <link rel="canonical" href="${canonicalUrl}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:type" content="article" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:site_name" content="HTML Docs" />
  <meta property="og:image" content="${ogImageUrl}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:image" content="${ogImageUrl}" />
  <script type="application/ld+json">${structuredData}<\/script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; background: #525659; font-family: system-ui, -apple-system, sans-serif; }
    .toolbar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px; background: #323639; color: #e8eaed; font-size: 14px; }
    .toolbar a { color: #8ab4f8; text-decoration: none; font-size: 12px; }
    .toolbar a:hover { text-decoration: underline; }
    .viewer { flex: 1; overflow: auto; display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px; }
    .page-canvas { background: white; box-shadow: 0 2px 8px rgba(0,0,0,0.3); }
    .loading { display: flex; align-items: center; justify-content: center; height: calc(100vh - 48px); color: #e8eaed; }
    body { display: flex; flex-direction: column; }
  </style>
</head>
<body>
  <div class="toolbar">
    <span id="page-info">Loading...</span>
    <a href="/" target="_blank">HTML Docs</a>
  </div>
  <div class="viewer" id="viewer">
    <div class="loading">Loading PDF...</div>
  </div>
  <script type="module">
    import * as pdfjsLib from 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';

    const viewer = document.getElementById('viewer');
    const pageInfo = document.getElementById('page-info');

    try {
      const doc = await pdfjsLib.getDocument(${JSON.stringify(pdfUrl)}).promise;
      viewer.innerHTML = '';
      pageInfo.textContent = doc.numPages + ' page' + (doc.numPages !== 1 ? 's' : '');

      const containerWidth = viewer.clientWidth - 32;

      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 1 });
        const scale = Math.min(containerWidth / vp.width, 2);
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.className = 'page-canvas';
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        canvas.width = viewport.width * dpr;
        canvas.height = viewport.height * dpr;
        canvas.style.width = viewport.width + 'px';
        canvas.style.height = viewport.height + 'px';
        ctx.scale(dpr, dpr);
        viewer.appendChild(canvas);

        await page.render({ canvasContext: ctx, viewport }).promise;
      }
    } catch (e) {
      viewer.innerHTML = '<div class="loading">Failed to load PDF</div>';
      console.error(e);
    }
  </script>
</body>
</html>`
}

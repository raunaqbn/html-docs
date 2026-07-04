import { escapeHtml } from '@/lib/site-render'

/**
 * Shared site chrome — the navigation sidebar injected into every
 * published page of a site (page tree grouped by section, search box,
 * prev/next). Rendered with DECLARATIVE SHADOW DOM so the page's own
 * CSS cannot bleed into the chrome and the chrome's styles cannot leak
 * into the page — the same isolation philosophy as the editor's
 * shadow-DOM viewer, but SSR'd and SEO-visible.
 *
 * Layout strategy: the sidebar is position:fixed on the left; a small
 * <style> in <head> gives <html> a matching padding-left on desktop so
 * page content shifts over. Pages that manage their own full-viewport
 * layout can opt out via site.theme.chrome === 'none'.
 */

export interface SitePageNav {
  title: string
  pageSlug: string
  /** Section heading (immediate subfolder name), '' for root pages. */
  section: string
  position: number
}

export interface SiteChromeInput {
  siteSlug: string
  siteName: string
  access: 'public' | 'private'
  theme: {
    accent?: string
    logo_url?: string
    footer_text?: string
    chrome?: 'full' | 'none'
  }
  pages: SitePageNav[]
  /** page_slug of the page being served; '' when serving the index. */
  currentPageSlug: string
  /**
   * URL prefix for page links: '/site/<slug>' on html-docs.com, '' when
   * served from a custom domain (links become root-relative there).
   */
  basePath?: string
}

const SIDEBAR_WIDTH = 272

/** Default tokens — paper/ink/citron (route serves raw HTML, no Tailwind). */
const INK = '#151513'
const PAPER = '#FAFAF7'
const SOFT = '#55514B'
const FAINT = '#8B867D'
const HAIR = 'rgba(21,21,19,0.10)'
const WASH = '#F2EDC0'

export function buildSiteChrome(input: SiteChromeInput): {
  headHtml: string
  bodyPrefixHtml: string
} {
  if (input.theme.chrome === 'none') {
    return { headHtml: '', bodyPrefixHtml: '' }
  }

  const accent = safeCssColor(input.theme.accent) ?? INK
  const basePath = input.basePath ?? `/site/${encodeURIComponent(input.siteSlug)}`
  const ordered = [...input.pages].sort((a, b) =>
    a.section === b.section
      ? a.position - b.position
      : a.section.localeCompare(b.section),
  )
  // Root pages (no section) come first, in position order.
  const rootPages = ordered.filter((p) => !p.section)
  const sectioned = ordered.filter((p) => p.section)
  const sections = new Map<string, SitePageNav[]>()
  for (const p of sectioned) {
    const list = sections.get(p.section) ?? []
    list.push(p)
    sections.set(p.section, list)
  }

  const flat = [...rootPages, ...sectioned]
  const currentIdx = flat.findIndex((p) => p.pageSlug === input.currentPageSlug)
  const prev = currentIdx > 0 ? flat[currentIdx - 1] : null
  const next =
    currentIdx >= 0 && currentIdx < flat.length - 1 ? flat[currentIdx + 1] : null

  const pageLink = (p: SitePageNav) => {
    const href = `${basePath}/${encodeURIComponent(p.pageSlug)}`
    const current = p.pageSlug === input.currentPageSlug
    return `<a class="pg${current ? ' on' : ''}" href="${href}"${current ? ' aria-current="page"' : ''}>${escapeHtml(p.title || 'Untitled')}</a>`
  }

  const navHtml = [
    rootPages.map(pageLink).join(''),
    ...[...sections.entries()].map(
      ([section, pages]) =>
        `<div class="sec">${escapeHtml(section)}</div>${pages.map(pageLink).join('')}`,
    ),
  ].join('')

  const logo = input.theme.logo_url
    ? `<img class="logo" src="${escapeHtml(input.theme.logo_url)}" alt="" />`
    : ''
  const footerText = input.theme.footer_text
    ? escapeHtml(input.theme.footer_text)
    : `Published with <a href="https://www.html-docs.com" style="color:inherit">HTML Docs</a>`

  // Head: shift page content right on desktop. html-level padding is the
  // least invasive push (body margins are commonly author-controlled).
  const headHtml = `
<style id="hd-site-chrome-layout">
  @media (min-width: 1024px) {
    html { padding-left: ${SIDEBAR_WIDTH}px !important; }
  }
</style>`

  // The sidebar itself lives in a declarative shadow root on a host div.
  const bodyPrefixHtml = `
<div id="hd-site-chrome">
  <template shadowrootmode="open">
    <style>
      :host { all: initial; }
      * { margin: 0; padding: 0; box-sizing: border-box; }
      .toggle {
        position: fixed; z-index: 2147483646; left: 16px; bottom: 16px;
        width: 44px; height: 44px; border-radius: 10px;
        background: ${INK}; color: ${PAPER}; border: none; cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        font: 600 18px/1 system-ui, -apple-system, sans-serif;
        box-shadow: 0 2px 8px rgba(0,0,0,.18);
      }
      aside {
        position: fixed; z-index: 2147483645; top: 0; left: 0; bottom: 0;
        width: ${SIDEBAR_WIDTH}px; background: ${PAPER};
        border-right: 1px solid ${HAIR};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13.5px; color: ${SOFT};
        display: flex; flex-direction: column;
        transform: translateX(-100%); transition: transform .18s ease;
      }
      :host([data-open]) aside { transform: translateX(0); }
      @media (min-width: 1024px) {
        aside { transform: none; }
        .toggle { display: none; }
      }
      .head {
        padding: 18px 18px 14px; border-bottom: 1px solid ${HAIR};
        display: flex; align-items: center; gap: 10px;
      }
      .logo { width: 22px; height: 22px; border-radius: 5px; object-fit: contain; }
      .name {
        font-weight: 600; color: ${INK}; text-decoration: none;
        font-size: 14px; letter-spacing: -0.01em;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .search { padding: 12px 14px 4px; }
      .search input {
        width: 100%; padding: 7px 10px; font-size: 12.5px;
        border: 1px solid ${HAIR}; border-radius: 7px;
        background: #fff; color: ${INK}; outline: none;
        font-family: inherit;
      }
      .search input:focus { box-shadow: 0 0 0 3px #FFD84D; border-color: transparent; }
      .results { padding: 0 14px; }
      .results a {
        display: block; padding: 7px 8px; border-radius: 6px;
        color: ${SOFT}; text-decoration: none; font-size: 12.5px;
      }
      .results a b { color: ${INK}; display: block; font-size: 13px; }
      .results a:hover { background: ${WASH}; }
      nav { flex: 1; overflow-y: auto; padding: 10px 14px 14px; }
      .sec {
        font-size: 10.5px; letter-spacing: .09em; text-transform: uppercase;
        color: ${FAINT}; font-weight: 700; margin: 16px 0 4px; padding: 0 8px;
      }
      .pg {
        display: block; padding: 6px 8px; border-radius: 6px;
        color: ${SOFT}; text-decoration: none; margin: 1px 0;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .pg:hover { color: ${INK}; background: rgba(21,21,19,0.05); }
      .pg.on { background: ${WASH}; color: ${INK}; font-weight: 600; }
      .foot {
        border-top: 1px solid ${HAIR}; padding: 12px 14px;
        font-size: 11.5px; color: ${FAINT};
      }
      .pn { display: flex; gap: 8px; margin-bottom: 10px; }
      .pn a {
        flex: 1; min-width: 0; padding: 7px 9px; border: 1px solid ${HAIR};
        border-radius: 7px; text-decoration: none; color: ${SOFT};
        font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .pn a:hover { border-color: ${accent}; color: ${INK}; }
      .pn .nx { text-align: right; }
      .accent-bar { height: 3px; background: ${accent}; }
      .foot a { text-decoration: none; }
    </style>
    <button class="toggle" aria-label="Toggle navigation">☰</button>
    <aside>
      <div class="accent-bar"></div>
      <div class="head">
        ${logo}
        <a class="name" href="${basePath || '/'}">${escapeHtml(input.siteName)}</a>
      </div>
      <div class="search">
        <input type="search" placeholder="Search ${escapeHtml(input.siteName)}…" aria-label="Search this site" />
      </div>
      <div class="results"></div>
      <nav>${navHtml}</nav>
      <div class="foot">
        ${prev || next ? `<div class="pn">${prev ? `<a href="${basePath}/${encodeURIComponent(prev.pageSlug)}">← ${escapeHtml(prev.title || 'Untitled')}</a>` : '<span style="flex:1"></span>'}${next ? `<a class="nx" href="${basePath}/${encodeURIComponent(next.pageSlug)}">${escapeHtml(next.title || 'Untitled')} →</a>` : ''}</div>` : ''}
        ${footerText}
      </div>
    </aside>
  </template>
</div>
<script>
(function(){
  var host = document.getElementById('hd-site-chrome');
  if (!host || !host.shadowRoot) return;
  var root = host.shadowRoot;
  var btn = root.querySelector('.toggle');
  if (btn) btn.addEventListener('click', function(){
    if (host.hasAttribute('data-open')) host.removeAttribute('data-open');
    else host.setAttribute('data-open', '');
  });
  // Site search — wired to /api/v1/search (Phase 3). Debounced; renders
  // top hits into .results. Fails silent if the endpoint is absent.
  var input = root.querySelector('.search input');
  var results = root.querySelector('.results');
  var SITE = ${JSON.stringify(input.siteSlug)};
  var t = null;
  if (input && results) input.addEventListener('input', function(){
    clearTimeout(t);
    var q = input.value.trim();
    if (q.length < 2) { results.innerHTML = ''; return; }
    t = setTimeout(function(){
      fetch('/api/v1/search?site=' + encodeURIComponent(SITE) + '&q=' + encodeURIComponent(q))
        .then(function(r){ return r.ok ? r.json() : { results: [] }; })
        .then(function(data){
          var items = (data.results || []).slice(0, 6);
          results.innerHTML = items.map(function(it){
            return '<a href="' + it.url + '"><b></b><span></span></a>';
          }).join('');
          var links = results.querySelectorAll('a');
          items.forEach(function(it, i){
            links[i].querySelector('b').textContent = it.title || 'Untitled';
            links[i].querySelector('span').textContent = it.snippet_text || '';
          });
        })
        .catch(function(){});
    }, 220);
  });
})();
</script>`

  return { headHtml, bodyPrefixHtml }
}

/**
 * Inject chrome fragments into a rendered page's HTML — the same
 * targeted-regex seam injectOpenGraphTags/injectViewTracker use.
 */
export function injectSiteChrome(
  html: string,
  chrome: { headHtml: string; bodyPrefixHtml: string },
): string {
  let out = html
  if (chrome.headHtml) {
    if (/<head[^>]*>/i.test(out)) {
      out = out.replace(/<head([^>]*)>/i, `<head$1>${chrome.headHtml}`)
    } else if (/<html[^>]*>/i.test(out)) {
      out = out.replace(/<html([^>]*)>/i, `<html$1><head>${chrome.headHtml}</head>`)
    } else {
      out = `<head>${chrome.headHtml}</head>\n${out}`
    }
  }
  if (chrome.bodyPrefixHtml) {
    if (/<body[^>]*>/i.test(out)) {
      out = out.replace(/<body([^>]*)>/i, `<body$1>${chrome.bodyPrefixHtml}`)
    } else {
      out = `${chrome.bodyPrefixHtml}${out}`
    }
  }
  return out
}

/** Allow only simple, safe CSS color values for the theme accent. */
function safeCssColor(value: string | undefined): string | null {
  if (!value) return null
  const v = value.trim()
  if (/^#[0-9a-fA-F]{3,8}$/.test(v)) return v
  if (/^[a-zA-Z]{3,20}$/.test(v)) return v
  return null
}

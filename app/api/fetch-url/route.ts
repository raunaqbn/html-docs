import { NextRequest, NextResponse } from 'next/server'

// Raw HTML size limit before CSS inlining.
const MAX_HTML_BYTES = 400 * 1024 // 400 KB
// Max number of external stylesheets to inline. Keeps fetch time bounded.
const MAX_STYLESHEETS = 10
// Max bytes per individual stylesheet to inline.
const MAX_CSS_BYTES = 300 * 1024 // 300 KB per sheet

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; HTMLEditor/1.0)',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
}

/**
 * Resolve all relative URLs in HTML attributes to absolute so that images,
 * anchors, and other resources render correctly when the HTML is displayed
 * in a shadow DOM without a matching base URL.
 *
 * Handles: src, href (non-stylesheet), action, data, poster
 * Skips: data: URIs, javascript: URLs, mailto:, tel:, #fragments,
 *        already-absolute https?:// URLs, and stylesheet hrefs (those are
 *        handled separately via inlining).
 */
function resolveRelativeUrls(html: string, base: URL): string {
  // Resolve src="..." for img, script, source, audio, video, input, etc.
  html = html.replace(
    /(\s(?:src|action|poster|data)=)(["'])(?!https?:|data:|javascript:|\/\/|#)([^"']*)\2/gi,
    (_, attr, quote, path) => {
      try {
        return `${attr}${quote}${new URL(path, base).href}${quote}`
      } catch {
        return _
      }
    },
  )

  // Resolve href="..." for <a>, <area>, <base> — but NOT <link rel="stylesheet">
  // (those are inlined below). We target href on non-link elements by excluding
  // the <link tag pattern.  A simpler heuristic: only rewrite hrefs that are
  // not preceded by rel="stylesheet" on the same tag. Because attribute order
  // varies we just do a blanket resolve and let the stylesheet inliner skip
  // already-absolute URLs.
  html = html.replace(
    /(\shref=)(["'])(?!https?:|data:|javascript:|mailto:|tel:|\/\/|#)([^"']*)\2/gi,
    (_, attr, quote, path) => {
      try {
        return `${attr}${quote}${new URL(path, base).href}${quote}`
      } catch {
        return _
      }
    },
  )

  // Add <base href> so any URL we missed still resolves in the browser.
  const baseTag = `<base href="${base.href}">`
  if (/<head[\s>]/i.test(html)) {
    html = html.replace(/(<head[\s>][^>]*>)/i, `$1\n  ${baseTag}`)
  } else {
    html = baseTag + html
  }

  return html
}

/**
 * Find all <link rel="stylesheet" href="..."> tags and return their resolved URLs.
 */
function extractStylesheetUrls(html: string, base: URL): string[] {
  const urls: string[] = []
  const linkRe = /<link\b[^>]*>/gi
  let match
  while ((match = linkRe.exec(html)) !== null) {
    const tag = match[0]
    if (!/rel=["']stylesheet["']/i.test(tag) && !/rel=["'][^"']*stylesheet[^"']*["']/i.test(tag)) continue
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i)
    if (!hrefMatch) continue
    const href = hrefMatch[1]
    if (/^(data:|javascript:)/i.test(href)) continue
    try {
      urls.push(new URL(href, base).href)
    } catch {
      // skip malformed
    }
  }
  return urls
}

/**
 * Fetch a CSS file, resolve its internal url() references to absolute,
 * and return the CSS text. Returns null on failure.
 */
async function fetchAndProcessCss(cssUrl: string): Promise<string | null> {
  try {
    const res = await fetch(cssUrl, {
      headers: { 'User-Agent': FETCH_HEADERS['User-Agent'] },
      // Short timeout via signal — Vercel functions have a 10-s limit on hobby plan
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return null
    const contentLength = Number(res.headers.get('content-length') || 0)
    if (contentLength > MAX_CSS_BYTES) return null

    let css = await res.text()
    if (css.length > MAX_CSS_BYTES) return null

    const cssBase = new URL(cssUrl)

    // Resolve url() references (fonts, background images, etc.)
    css = css.replace(
      /url\(\s*(["']?)(?!https?:|data:|#)([^)"']+)\1\s*\)/gi,
      (_, quote, path) => {
        try {
          return `url(${quote}${new URL(path.trim(), cssBase).href}${quote})`
        } catch {
          return _
        }
      },
    )

    return css
  } catch {
    return null
  }
}

/**
 * Replace <link rel="stylesheet" href="..."> tags with inlined <style> blocks.
 * Stylesheets that fail to fetch are left as-is (already resolved to absolute
 * by resolveRelativeUrls so the browser can still try to load them).
 */
async function inlineStylesheets(html: string, base: URL): Promise<string> {
  const stylesheetUrls = extractStylesheetUrls(html, base)
  const toInline = stylesheetUrls.slice(0, MAX_STYLESHEETS)

  // Fetch all stylesheets in parallel.
  const cssResults = await Promise.all(toInline.map(fetchAndProcessCss))

  // Replace each matching <link> tag with a <style> block.
  let i = 0
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel=["']stylesheet["']/i.test(tag)) return tag
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i)
    if (!hrefMatch) return tag

    const css = cssResults[i++]
    if (css == null) return tag // fetch failed — leave original (now absolute) href
    return `<style data-inlined-from="${hrefMatch[1]}">\n${css}\n</style>`
  })

  return html
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url')

  if (!url) {
    return NextResponse.json({ error: 'URL is required' }, { status: 400 })
  }

  try {
    const parsedUrl = new URL(url)

    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return NextResponse.json({ error: 'Invalid URL protocol' }, { status: 400 })
    }

    const response = await fetch(url, {
      headers: FETCH_HEADERS,
      redirect: 'follow',
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const contentType = response.headers.get('content-type') || ''
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return NextResponse.json({ error: 'URL does not return HTML content' }, { status: 400 })
    }

    // Early bail-out on Content-Length before buffering the body.
    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: 'This page is too large to import via URL (max 400 KB). Try uploading the HTML file directly instead.' },
        { status: 413 },
      )
    }

    let html = await response.text()

    if (html.length > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: 'This page is too large to import via URL (max 400 KB). Try uploading the HTML file directly instead.' },
        { status: 413 },
      )
    }

    // Use the final URL after redirects as the base for resolving relative paths.
    const base = new URL(response.url || url)

    // 1. Resolve relative attribute URLs → absolute so shadow DOM can load them.
    html = resolveRelativeUrls(html, base)

    // 2. Fetch and inline external stylesheets so the page renders correctly
    //    in the shadow DOM (which can't load relative stylesheet hrefs).
    html = await inlineStylesheets(html, base)

    return NextResponse.json({ html })
  } catch (error) {
    console.error('Failed to fetch URL:', error)
    return NextResponse.json(
      { error: 'Failed to fetch URL. The website may be blocking requests.' },
      { status: 500 },
    )
  }
}

/**
 * Shared payload parsing for the agent-facing document API.
 *
 * Both `POST /api/v1/docs` (create) and `PUT /api/v1/docs/:id` (update) accept
 * the same body shapes — raw HTML, raw markdown, or a JSON envelope — so the
 * content negotiation lives here and is imported by both routes.
 */

import { NextRequest } from 'next/server'
import { extractTitle } from '@/lib/html-parser'
import { markdownToHtmlDoc } from '@/lib/markdown-to-html'
import { getShareBaseUrl } from '@/lib/share-url'

export const MAX_BODY_BYTES = 2 * 1024 * 1024 // 2 MB

/** Parsed, validated document payload ready to import or replace. */
export type ParsedDocPayload =
  | { ok: true; html: string; title: string }
  | { ok: false; status: number; error: string }

/**
 * Negotiate the request body into final HTML + a title.
 *
 * Accepts `application/json` (`{ html?, markdown?, title? }`), `text/markdown`,
 * `text/html`, or anything else (sniffed). Markdown is converted to a full HTML
 * doc. Returns a typed error (with the HTTP status to send) on empty/oversized
 * bodies or invalid JSON.
 */
export async function parseDocPayload(req: NextRequest): Promise<ParsedDocPayload> {
  const contentType = (req.headers.get('content-type') || '').toLowerCase()

  let rawContent = ''
  let explicitMarkdown = false
  let explicitHtml = false
  let title = req.nextUrl.searchParams.get('title')?.trim() || ''
  if (!title) title = req.headers.get('x-doc-title')?.trim() || ''

  if (contentType.includes('application/json')) {
    let body: { html?: string; markdown?: string; title?: string }
    try {
      body = await req.json()
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON body.' }
    }
    if (!title && typeof body.title === 'string') title = body.title.trim()
    if (typeof body.html === 'string' && body.html.trim()) {
      rawContent = body.html
      explicitHtml = true
    } else if (typeof body.markdown === 'string' && body.markdown.trim()) {
      rawContent = body.markdown
      explicitMarkdown = true
    }
  } else {
    rawContent = await req.text()
    explicitMarkdown =
      contentType.includes('text/markdown') || contentType.includes('text/x-markdown')
    explicitHtml = contentType.includes('text/html')
  }

  if (!rawContent.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'Empty request body. Send HTML or markdown as the body.',
    }
  }
  if (Buffer.byteLength(rawContent, 'utf8') > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Document too large (max 2 MB).' }
  }

  const isHtml = explicitHtml || (!explicitMarkdown && looksLikeHtmlMarkup(rawContent))

  if (!title) {
    title = isHtml ? extractTitle(rawContent) : deriveMarkdownTitle(rawContent)
  }

  const html = isHtml ? rawContent : markdownToHtmlDoc(rawContent, title)
  return { ok: true, html, title }
}

export function looksLikeHtmlMarkup(value: string): boolean {
  return (
    /<!doctype\s+html/i.test(value) ||
    /<(html|head|body|style|script|main|section|article|div|p|h[1-6]|ul|ol|li|table|blockquote|pre|br|span|strong|em|a|img)\b[^>]*>/i.test(
      value,
    )
  )
}

export function deriveMarkdownTitle(markdown: string): string {
  const heading = markdown.match(/^\s{0,3}#{1,6}\s+(.+)$/m)
  if (heading) return cleanTitle(heading[1])
  const firstLine = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
  return firstLine ? cleanTitle(firstLine) : 'Untitled Document'
}

export function cleanTitle(value: string): string {
  return value.replace(/[*_`#>]/g, '').trim().slice(0, 120) || 'Untitled Document'
}

/**
 * Build the shareable URL handed back to API callers.
 *
 * Prefers the clean short `/s/<code>` link; falls back to the long
 * `/d/<id>?token=…` form only when no share code is available. `present=1`
 * lands the recipient in the distraction-free presentation overlay.
 */
export function buildDocUrl(
  req: NextRequest,
  id: string,
  code: string | null,
  token: string | null,
): string {
  let base = getShareBaseUrl()
  if (!base) {
    const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')
    const host =
      req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
    base = `${proto}://${host}`
  }
  if (code) {
    return `${base}/s/${code}?present=1`
  }
  const query = new URLSearchParams()
  if (token) query.set('token', token)
  query.set('present', '1')
  return `${base}/d/${id}?${query.toString()}`
}

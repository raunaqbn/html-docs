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
import { markdownDocumentTitle } from '@html-docs/editor/structured/markdown'

export const MAX_BODY_BYTES = 2 * 1024 * 1024 // 2 MB

/** Parsed, validated document payload ready to import or replace. */
export type ParsedDocPayload =
  | {
      ok: true
      html: string
      title: string
      sourceFormat: 'html' | 'markdown'
      sourceMarkdown: string | null
      artifactMeta: ArtifactMeta
    }
  | { ok: false; status: number; error: string }

/** Optional metadata for sharing to the Artifacts feed. */
export interface ArtifactMeta {
  shareToArtifacts: boolean
  authorName: string | null
  tags: string[]
}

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

  // Artifact metadata — headers take priority, JSON body as fallback
  let shareToArtifacts = headerBool(req, 'x-share-to-artifacts')
  let authorName = req.headers.get('x-author-name')?.trim() || null
  let tags: string[] = parseHeaderTags(req.headers.get('x-article-tags'))

  if (contentType.includes('application/json')) {
    let body: {
      html?: string; markdown?: string; title?: string
      share_to_artifacts?: boolean; author_name?: string; tags?: string[]
    }
    try {
      body = await req.json()
    } catch {
      return { ok: false, status: 400, error: 'Invalid JSON body.' }
    }
    if (!title && typeof body.title === 'string') title = body.title.trim()
    // JSON body fills in anything not set by headers
    if (shareToArtifacts === false && body.share_to_artifacts === true) shareToArtifacts = true
    if (!authorName && typeof body.author_name === 'string') authorName = body.author_name.trim() || null
    if (!tags.length && Array.isArray(body.tags)) tags = body.tags.filter((t): t is string => typeof t === 'string').slice(0, 5)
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
  const artifactMeta: ArtifactMeta = { shareToArtifacts, authorName, tags }
  return {
    ok: true,
    html,
    title,
    sourceFormat: isHtml ? 'html' : 'markdown',
    sourceMarkdown: isHtml ? null : rawContent,
    artifactMeta,
  }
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
  return markdownDocumentTitle(markdown, 'Untitled Document')
}

export function cleanTitle(value: string): string {
  return value.replace(/[*_`#>]/g, '').trim().slice(0, 120) || 'Untitled Document'
}

/**
 * Return the editor, never presentation mode or a published website.
 * Owned docs use a stable account URL, independent of rotating share codes.
 * Anonymous docs retain their link credential so recipients can open them.
 * A URL does not grant additional permissions; the document's ACL still applies.
 */
export function buildDocUrl(
  req: NextRequest,
  id: string,
  code: string | null,
  token: string | null,
  ownerId?: string | null,
): string {
  let base = getShareBaseUrl()
  if (!base) {
    const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')
    const host =
      req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
    base = `${proto}://${host}`
  }
  if (ownerId) return `${base}/documents/${id}`
  if (code) return `${base}/s/${code}`
  const query = new URLSearchParams()
  if (token) query.set('token', token)
  const suffix = query.size ? `?${query.toString()}` : ''
  return `${base}/d/${id}${suffix}`
}


/** Parse a boolean header value (truthy: "true", "1", "yes"). */
function headerBool(req: NextRequest, name: string): boolean {
  const val = (req.headers.get(name) || '').trim().toLowerCase()
  return val === 'true' || val === '1' || val === 'yes'
}

/** Parse comma-separated tags from a header value. */
function parseHeaderTags(value: string | null): string[] {
  if (!value) return []
  return value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5)
}

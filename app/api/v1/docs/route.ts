import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { importDocument } from '@/lib/actions/documents'
import { extractTitle } from '@/lib/html-parser'
import { markdownToHtmlDoc } from '@/lib/markdown-to-html'
import { createAdminClient } from '@/lib/supabase/admin'
import { getShareBaseUrl } from '@/lib/share-url'

/**
 * Agent-facing document API.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a shareable,
 * unlisted HTML doc — no auth, no install. The created document is anonymous
 * (`owner_id` null, `visibility` 'unlisted'); `importDocument` takes that
 * branch on its own when called without an auth cookie.
 */

const MAX_BODY_BYTES = 2 * 1024 * 1024 // 2 MB

const USAGE = {
  endpoint: 'POST /api/v1/docs',
  description:
    'Turn an HTML or markdown document into a shareable HTML doc. Responds with { id, url }.',
  examples: [
    "curl -X POST <host>/api/v1/docs -H 'Content-Type: text/html' --data-binary @doc.html",
    "curl -X POST '<host>/api/v1/docs?title=My+Plan' -H 'Content-Type: text/markdown' --data-binary @doc.md",
  ],
}

export async function GET() {
  return NextResponse.json(USAGE)
}

export async function POST(req: NextRequest) {
  try {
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
        return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 })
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
      return NextResponse.json(
        { error: 'Empty request body. Send HTML or markdown as the body.' },
        { status: 400 },
      )
    }
    if (Buffer.byteLength(rawContent, 'utf8') > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Document too large (max 2 MB).' },
        { status: 413 },
      )
    }

    const isHtml = explicitHtml || (!explicitMarkdown && looksLikeHtmlMarkup(rawContent))

    if (!title) {
      title = isHtml ? extractTitle(rawContent) : deriveMarkdownTitle(rawContent)
    }

    const html = isHtml ? rawContent : markdownToHtmlDoc(rawContent, title)

    const doc = await importDocument(html, title)
    if (!doc?.id) {
      throw new Error('Document creation returned no id.')
    }

    // Anonymous imports land as 'unlisted' but without a share token. Mint one
    // so the returned link is stable and intentional.
    let shareToken: string | null = doc.share_token ?? null
    if (!shareToken) {
      shareToken = randomUUID().slice(0, 8)
      const admin = createAdminClient()
      const { error } = await admin
        .from('documents')
        .update({ share_token: shareToken })
        .eq('id', doc.id)
      if (error) {
        console.error('[v1/docs] share token update failed:', error)
        shareToken = null
      }
    }

    const url = buildDocUrl(req, doc.id, shareToken)
    return NextResponse.json({ id: doc.id, url }, { status: 201 })
  } catch (error) {
    console.error('[v1/docs] create failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to create document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

function looksLikeHtmlMarkup(value: string): boolean {
  return (
    /<!doctype\s+html/i.test(value) ||
    /<(html|head|body|style|script|main|section|article|div|p|h[1-6]|ul|ol|li|table|blockquote|pre|br|span|strong|em|a|img)\b[^>]*>/i.test(
      value,
    )
  )
}

function deriveMarkdownTitle(markdown: string): string {
  const heading = markdown.match(/^\s{0,3}#{1,6}\s+(.+)$/m)
  if (heading) return cleanTitle(heading[1])
  const firstLine = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
  return firstLine ? cleanTitle(firstLine) : 'Untitled Document'
}

function cleanTitle(value: string): string {
  return value.replace(/[*_`#>]/g, '').trim().slice(0, 120) || 'Untitled Document'
}

function buildDocUrl(req: NextRequest, id: string, token: string | null): string {
  let base = getShareBaseUrl()
  if (!base) {
    const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
    base = `${proto}://${host}`
  }
  // `present=1` makes the recipient land in the distraction-free
  // presentation overlay (mobile frame on phones) instead of the full
  // editor — a much friendlier first view of an agent-created doc.
  const query = new URLSearchParams()
  if (token) query.set('token', token)
  query.set('present', '1')
  return `${base}/d/${id}?${query.toString()}`
}

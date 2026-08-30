import { NextResponse } from 'next/server'
import { ImageResponse } from 'next/og'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'
import { renderOgScreenshot } from '@/lib/og/render-og-screenshot'

/**
 * Dynamic Open Graph image for documents.
 *
 * Primary: renders the actual document in headless Chromium at 1200×630
 * and captures a screenshot — the preview looks exactly like the real page.
 *
 * Fallback: if Chromium fails (cold start, timeout, etc.), falls back
 * to a Satori-rendered branded text card.
 *
 * Uses the admin Supabase client so link-unfurler bots (which have no
 * auth cookies) can resolve any shared or published document. Private
 * docs that have no share_token/share_code are excluded.
 */

// Pin the Node runtime: this route launches headless Chromium
// (puppeteer-core + @sparticuz/chromium) for the real screenshot, which
// cannot run on the Edge runtime. Without this, the Chromium import can be
// unavailable and every preview silently degrades to the branded card.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Chromium cold start + setContent + screenshot needs headroom. 30s was tight
// enough that cold renders timed out and fell back to the branded card; give
// the real screenshot room to land.
export const maxDuration = 60

const WIDTH = 1200
const HEIGHT = 630

// Citron design tokens for fallback card
const INK = '#151513'
const INK_SOFT = '#5C574F'
const CITRON = '#F0DC55'
const CREAM = '#F0EEE6'

/* ------------------------------------------------------------------ */
/*  Fallback: Satori card (used when Chromium is unavailable)          */
/* ------------------------------------------------------------------ */

function stripTags(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractBodyText(html: string, maxChars = 280): string {
  let cleaned = html
    .replace(/<(script|style|nav|header|footer|aside|svg|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(button|input|select|textarea|form)[^>]*>[\s\S]*?<\/\2>/gi, '')
  const pTags = [...cleaned.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
  const chunks: string[] = []
  let total = 0
  for (const m of pTags) {
    const text = stripTags(m[1]).trim()
    if (text.length < 10) continue
    chunks.push(text)
    total += text.length
    if (total >= maxChars) break
  }
  let result = chunks.join(' ')
  if (result.length > maxChars) {
    result = result.slice(0, maxChars).replace(/\s+\S*$/, '') + '…'
  }
  return result
}

function titleFontSize(len: number): number {
  if (len <= 30) return 42
  if (len <= 60) return 36
  if (len <= 100) return 30
  return 26
}

function fallbackCard(title: string, bodyText: string) {
  // Centered layout: link unfurlers (WhatsApp especially) often crop the
  // 1200×630 to a center square thumbnail. Centering the title + wordmark keeps
  // the preview legible under a square crop AND as a full-width banner, instead
  // of the old 68/32 split that stranded the brand column off-frame.
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        backgroundColor: CREAM,
        fontFamily: 'sans-serif',
        position: 'relative',
        padding: '72px 110px',
      }}
    >
      <div style={{ display: 'flex', position: 'absolute', top: 0, left: 0, right: 0, height: 10, backgroundColor: CITRON }} />

      <div
        style={{
          display: 'flex',
          fontSize: titleFontSize(title.length) + 6,
          fontWeight: 700,
          color: INK,
          lineHeight: 1.2,
          letterSpacing: -0.5,
          maxWidth: 920,
        }}
      >
        {title.length > 110 ? title.slice(0, 107) + '…' : title}
      </div>

      {bodyText && (
        <div
          style={{
            display: 'flex',
            marginTop: 24,
            fontSize: 22,
            color: INK_SOFT,
            lineHeight: 1.5,
            maxWidth: 820,
          }}
        >
          {bodyText.length > 150 ? bodyText.slice(0, 147) + '…' : bodyText}
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', marginTop: 44 }}>
        <span style={{ fontSize: 32, fontWeight: 300, color: '#ca8a04', lineHeight: 1 }}>&lt;</span>
        <span
          style={{
            fontSize: 26,
            fontWeight: 700,
            color: INK,
            letterSpacing: -0.5,
            borderBottom: '3px solid #ca8a04',
            padding: '0 6px 2px',
          }}
        >
          HTML Docs
        </span>
        <span style={{ fontSize: 32, fontWeight: 300, color: '#ca8a04', lineHeight: 1 }}>/&gt;</span>
      </div>

      <div style={{ display: 'flex', position: 'absolute', bottom: 0, left: 0, right: 0, height: 10, backgroundColor: CITRON }} />
    </div>
  )
}

function genericCard() {
  return fallbackCard(
    'Build beautiful docs with the richness of HTML.',
    'Import, edit, collaborate, and publish — then share with a single link.',
  )
}

/* ------------------------------------------------------------------ */
/*  Route handler                                                      */
/* ------------------------------------------------------------------ */

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    const admin = createAdminClient()
    const { data: doc } = await admin
      .from('documents')
      .select('title, visibility, share_token, share_code')
      .eq('id', id)
      .single()

    if (!doc) {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    const isSharedOrPublic =
      doc.visibility !== 'private' || doc.share_token || doc.share_code

    if (!isSharedOrPublic) {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    // Try to render a real Chromium screenshot of the document
    let html: string | null = null
    try {
      html = await getRenderedHtml(id)
    } catch {
      // fall through to Satori fallback
    }

    if (html) {
      try {
        const screenshot = await renderOgScreenshot(html)
        return new NextResponse(screenshot, {
          headers: {
            'Content-Type': 'image/png',
            'Content-Length': String(screenshot.byteLength),
            'Cache-Control':
              'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
          },
        })
      } catch (e) {
        console.warn('[og] Chromium screenshot failed, falling back to Satori:', id, e)
      }
    }

    // Satori fallback
    const title = (doc.title || 'Untitled Document').trim()
    let bodyText = ''
    if (html) {
      bodyText = extractBodyText(html, 280)
    }

    return new ImageResponse(
      fallbackCard(title, bodyText),
      {
        width: WIDTH,
        height: HEIGHT,
        headers: {
          'Cache-Control':
            'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
        },
      },
    )
  } catch {
    return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
  }
}

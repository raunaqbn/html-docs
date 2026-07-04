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

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const WIDTH = 1200
const HEIGHT = 630

// Citron design tokens for fallback card
const INK = '#151513'
const INK_SOFT = '#5C574F'
const INK_FAINT = '#8A847A'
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
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: CREAM,
        fontFamily: 'sans-serif',
        position: 'relative',
      }}
    >
      <div style={{ display: 'flex', width: '100%', height: 8, backgroundColor: CITRON }} />
      <div style={{ display: 'flex', flexGrow: 1, padding: '28px 40px' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '68%',
            backgroundColor: '#FFFFFF',
            borderRadius: 8,
            padding: '36px 40px',
            boxShadow: '0 2px 16px rgba(0,0,0,0.08)',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: titleFontSize(title.length),
              fontWeight: 700,
              color: INK,
              lineHeight: 1.25,
              letterSpacing: -0.5,
            }}
          >
            {title.length > 120 ? title.slice(0, 117) + '…' : title}
          </div>
          {bodyText && (
            <div
              style={{
                display: 'flex',
                marginTop: 20,
                fontSize: 18,
                color: INK_SOFT,
                lineHeight: 1.55,
              }}
            >
              {bodyText}
            </div>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '32%',
            paddingLeft: 32,
            justifyContent: 'space-between',
            paddingTop: 8,
            paddingBottom: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ fontSize: 38, fontWeight: 300, color: '#ca8a04', lineHeight: 1 }}>&lt;</span>
            <span
              style={{
                fontSize: 28,
                fontWeight: 700,
                color: INK,
                letterSpacing: -0.5,
                borderBottom: '3px solid #ca8a04',
                paddingBottom: 2,
                paddingLeft: 4,
                paddingRight: 4,
              }}
            >
              HTML Docs
            </span>
            <span style={{ fontSize: 38, fontWeight: 300, color: '#ca8a04', lineHeight: 1 }}>/&gt;</span>
          </div>
          <div style={{ display: 'flex', fontSize: 16, color: INK_FAINT, lineHeight: 1.4 }}>
            Beautiful documents with the richness of HTML
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', width: '100%', height: 6, backgroundColor: CITRON }} />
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

import { ImageResponse } from 'next/og'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'

/**
 * Dynamic Open Graph image for published /site/<slug> pages.
 *
 * Content-aware preview card — extracts real text from the document and
 * renders a miniature "document peek" via Satori (no Chromium needed).
 *
 * Uses admin client because published pages are public by definition.
 * Referenced from the OG meta tags injected by /site/[slug]/route.ts.
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const WIDTH = 1200
const HEIGHT = 630

// Citron design tokens
const INK = '#151513'
const INK_SOFT = '#5C574F'
const INK_FAINT = '#8A847A'
const CITRON = '#F0DC55'
const CREAM = '#F0EEE6'

/* ------------------------------------------------------------------ */
/*  HTML → text extraction helpers                                     */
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

function extractBgColor(html: string): string | null {
  const m = html.match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,8})/i)
  return m ? m[1] : null
}

/* ------------------------------------------------------------------ */
/*  Card renderers                                                     */
/* ------------------------------------------------------------------ */

function titleFontSize(len: number): number {
  if (len <= 30) return 42
  if (len <= 60) return 36
  if (len <= 100) return 30
  return 26
}

function documentCard(opts: {
  title: string
  bodyText: string
  bgColor?: string | null
}) {
  const { title, bodyText, bgColor } = opts
  const pageBg = bgColor || '#FFFFFF'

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

      <div
        style={{
          display: 'flex',
          flexGrow: 1,
          padding: '28px 40px 28px 40px',
        }}
      >
        {/* Document page preview */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            width: '68%',
            backgroundColor: pageBg,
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
                letterSpacing: 0.1,
              }}
            >
              {bodyText}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: 100,
              background: `linear-gradient(rgba(255,255,255,0), ${pageBg})`,
            }}
          />
        </div>

        {/* Brand column */}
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
            <span
              style={{
                fontSize: 38,
                fontWeight: 300,
                color: '#ca8a04',
                lineHeight: 1,
              }}
            >
              &lt;
            </span>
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
            <span
              style={{
                fontSize: 38,
                fontWeight: 300,
                color: '#ca8a04',
                lineHeight: 1,
              }}
            >
              /&gt;
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              fontSize: 16,
              color: INK_FAINT,
              lineHeight: 1.4,
            }}
          >
            Beautiful documents with the richness of HTML
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', width: '100%', height: 6, backgroundColor: CITRON }} />
    </div>
  )
}

function genericCard() {
  return documentCard({
    title: 'Build beautiful docs with the richness of HTML.',
    bodyText: 'Import, edit, collaborate, and publish — then share with a single link.',
  })
}

/* ------------------------------------------------------------------ */
/*  Route handler                                                      */
/* ------------------------------------------------------------------ */

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await params

    const admin = createAdminClient()
    const { data: doc } = await admin
      .from('documents')
      .select('id, title, published_at')
      .eq('published_slug', slug)
      .maybeSingle()

    if (!doc || !doc.published_at) {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    const title = (doc.title || 'Untitled Document').trim()

    let bodyText = ''
    let bgColor: string | null = null
    try {
      const html = await getRenderedHtml(doc.id)
      if (html) {
        bodyText = extractBodyText(html, 280)
        bgColor = extractBgColor(html)
      }
    } catch (e) {
      console.warn('[og/site] failed to extract document content:', slug, e)
    }

    return new ImageResponse(
      documentCard({ title, bodyText, bgColor }),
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

import { ImageResponse } from 'next/og'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'
import { renderOgScreenshot } from '@/lib/og/render-og-screenshot'

/**
 * Dynamic Open Graph image for documents.
 *
 * **Screenshot mode** (default): renders the actual document HTML in
 * headless Chromium and captures a 1200×630 screenshot, so the preview
 * in WhatsApp / Slack / iMessage looks like the real document.
 *
 * **Card fallback**: if the screenshot fails or the doc has no rendered
 * HTML, falls back to a branded title card using next/og ImageResponse.
 *
 * Uses the admin Supabase client so link-unfurler bots (which have no
 * auth cookies) can resolve any shared or published document. Private
 * docs that have no share_token/share_code are excluded — no title leak.
 *
 * Referenced from `generateMetadata` in `/d/[id]` and `/s/[code]`.
 */

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const WIDTH = 1200
const HEIGHT = 630

const CREAM = '#F0EEE6'
const INK = '#2A2723'
const INK_SOFT = '#5C574F'
const INK_FAINT = '#8A847A'
const ACCENT = '#F0DC55'

function titleFontSize(len: number): number {
  if (len <= 28) return 68
  if (len <= 52) return 54
  if (len <= 84) return 44
  return 36
}

function card(opts: { title: string; subtitle: string }) {
  const { title, subtitle } = opts
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: CREAM,
        fontFamily: 'sans-serif',
      }}
    >
      {/* brand stripe */}
      <div style={{ display: 'flex', width: '100%', height: 14, backgroundColor: ACCENT }} />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: '56px 110px',
        }}
      >
        {/* brand */}
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              width: 56,
              height: 56,
              borderRadius: 14,
              backgroundColor: '#151513',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontSize: 34,
              fontWeight: 700,
            }}
          >
            H
          </div>
          <div
            style={{
              display: 'flex',
              marginLeft: 16,
              fontSize: 24,
              fontWeight: 700,
              letterSpacing: 5,
              color: INK_FAINT,
            }}
          >
            HTML DOCS
          </div>
        </div>

        {/* title */}
        <div
          style={{
            display: 'flex',
            marginTop: 44,
            maxWidth: 760,
            fontSize: titleFontSize(title.length),
            fontWeight: 700,
            color: INK,
            lineHeight: 1.15,
            letterSpacing: -1,
            textAlign: 'center',
          }}
        >
          {title}
        </div>

        {/* subtitle */}
        <div
          style={{
            display: 'flex',
            marginTop: 30,
            fontSize: 26,
            color: INK_SOFT,
            textAlign: 'center',
          }}
        >
          {subtitle}
        </div>
      </div>
    </div>
  )
}

function genericCard() {
  return card({
    title: 'Build beautiful docs with the richness of HTML.',
    subtitle: 'Import, edit, collaborate, and publish',
  })
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    // Admin client — unfurler bots have no auth cookies, so RLS would
    // block the query. Admin bypasses that for any document that should
    // be previewable (shared or published).
    const admin = createAdminClient()
    const { data: doc } = await admin
      .from('documents')
      .select('title, visibility, share_token, share_code')
      .eq('id', id)
      .single()

    // No doc, or strictly private with no share mechanism → generic card.
    // "Private" with a share_token/share_code is an unlisted shared doc —
    // those DO get a real preview because the link itself is the secret.
    if (!doc) {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    const isSharedOrPublic =
      doc.visibility !== 'private' || doc.share_token || doc.share_code

    if (!isSharedOrPublic) {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    let title = (doc.title || 'Untitled Document').trim()
    if (title.length > 140) title = `${title.slice(0, 137)}…`

    // Try rendering a real screenshot of the document
    try {
      const html = await getRenderedHtml(id)
      if (html) {
        const screenshotBuffer = await renderOgScreenshot(html)
        return new Response(screenshotBuffer, {
          headers: {
            'Content-Type': 'image/png',
            'Cache-Control':
              'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
          },
        })
      } else {
        console.warn('[og] getRenderedHtml returned empty for doc:', id)
      }
    } catch (screenshotErr) {
      // Log the actual error so we can debug in Vercel
      console.error('[og] screenshot failed for doc:', id, screenshotErr)
    }

    // Fallback: branded title card
    return new ImageResponse(
      card({ title, subtitle: 'View & collaborate in HTML Docs' }),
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

import { ImageResponse } from 'next/og'
import { createClient } from '@/lib/supabase/server'

/**
 * Dynamic Open Graph image for shared documents.
 *
 * Returns a 1200x630 branded card (doc title + HTML Docs styling) that link
 * unfurlers — iMessage, Slack, Twitter, etc. — show as the preview image.
 * Referenced from `generateMetadata` in `/d/[id]` and `/s/[code]`.
 *
 * Private (or missing) docs render a generic branded card so no title leaks.
 */

export const dynamic = 'force-dynamic'

const WIDTH = 1200
const HEIGHT = 630

const CREAM = '#F0EEE6'
const INK = '#2A2723'
const INK_SOFT = '#5C574F'
const INK_FAINT = '#8A847A'
const ACCENT = '#CC785C'

function titleFontSize(len: number): number {
  if (len <= 28) return 68
  if (len <= 52) return 54
  if (len <= 84) return 44
  return 36
}

/**
 * The card is 1200x630 (the standard large-image ratio), but link
 * unfurlers don't all render it that way — WhatsApp & co. crop it down
 * to a small SQUARE thumbnail. The old layout put the logo top-left,
 * the title across the full width and a footer in the corners, so the
 * square crop sliced straight through everything.
 *
 * Fix: stack the logo + title + subtitle in one column, centred both
 * ways, with the title width-capped so it stays near the middle. A
 * centre-square crop of that still shows a coherent, on-brand card.
 */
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
              backgroundColor: ACCENT,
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

    const supabase = await createClient()
    const { data: doc } = await supabase
      .from('documents')
      .select('title, visibility')
      .eq('id', id)
      .single()

    // No title leaks for private or missing docs.
    if (!doc || doc.visibility === 'private') {
      return new ImageResponse(genericCard(), { width: WIDTH, height: HEIGHT })
    }

    let title = (doc.title || 'Untitled Document').trim()
    if (title.length > 140) title = `${title.slice(0, 137)}…`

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

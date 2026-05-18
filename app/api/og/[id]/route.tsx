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
const BAR = '#DCD7C9'

function titleFontSize(len: number): number {
  if (len <= 28) return 66
  if (len <= 52) return 54
  if (len <= 84) return 44
  return 36
}

function card(opts: { title: string; subtitle: string; showBars: boolean }) {
  const { title, subtitle, showBars } = opts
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
      <div style={{ display: 'flex', width: '100%', height: 12, backgroundColor: ACCENT }} />

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flexGrow: 1,
          padding: '60px 80px',
        }}
      >
        {/* header */}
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
              marginLeft: 18,
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: 4,
              color: INK_FAINT,
            }}
          >
            HTML DOCS
          </div>
        </div>

        {/* body */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flexGrow: 1,
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              fontSize: titleFontSize(title.length),
              fontWeight: 700,
              color: INK,
              lineHeight: 1.15,
              letterSpacing: -1,
            }}
          >
            {title}
          </div>
          {showBars ? (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 42 }}>
              <div
                style={{ display: 'flex', width: 540, height: 16, borderRadius: 8, backgroundColor: BAR }}
              />
              <div
                style={{
                  display: 'flex',
                  width: 440,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: BAR,
                  marginTop: 18,
                }}
              />
              <div
                style={{
                  display: 'flex',
                  width: 330,
                  height: 16,
                  borderRadius: 8,
                  backgroundColor: BAR,
                  marginTop: 18,
                }}
              />
            </div>
          ) : null}
        </div>

        {/* footer */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', fontSize: 24, color: INK_SOFT }}>{subtitle}</div>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div style={{ display: 'flex', width: 12, height: 12, borderRadius: 6, backgroundColor: ACCENT }} />
            <div style={{ display: 'flex', marginLeft: 10, fontSize: 22, fontWeight: 600, color: ACCENT }}>
              html-docs.com
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function genericCard() {
  return card({
    title: 'Build beautiful docs with the richness of HTML.',
    subtitle: 'Import, edit, collaborate, and publish',
    showBars: false,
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
      card({ title, subtitle: 'View & collaborate in HTML Docs', showBars: true }),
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

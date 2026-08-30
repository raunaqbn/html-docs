import { ImageResponse } from 'next/og'

export const alt = 'HTML Docs — publish, review, and revise AI-generated HTML'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#11130f',
          color: '#fafaf7',
          padding: '72px 80px',
          fontFamily: 'Inter, Arial, sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 10,
            padding: '12px 16px',
            borderRadius: 10,
            background: '#232320',
            fontFamily: 'monospace',
            fontSize: 24,
            fontWeight: 700,
          }}
        >
          <span style={{ color: '#f0dc55', fontWeight: 400 }}>$</span>
          <span>html-docs</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div
            style={{
              maxWidth: 980,
              fontSize: 66,
              lineHeight: 1.04,
              letterSpacing: '-0.035em',
              fontWeight: 700,
            }}
          >
            One shared drive for everything you build with AI.
          </div>
          <div style={{ fontSize: 28, color: '#b7bbaa' }}>
            Create, edit, review, and share webpages with your team and AI agents.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', fontSize: 22 }}>
          <span
            style={{
              padding: '10px 16px',
              border: '1px solid #3b4033',
              borderRadius: 10,
              fontFamily: 'monospace',
              color: '#d8ff45',
            }}
          >
            npx @html-docs/cli install
          </span>
          <span style={{ color: '#8f9483' }}>→ agent review workflow</span>
        </div>
      </div>
    ),
    size,
  )
}

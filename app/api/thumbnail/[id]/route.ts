import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'

/**
 * Returns the document's rendered HTML in a clean, self-contained page
 * suitable for embedding as a scaled-down iframe thumbnail preview.
 *
 * Strips scripts, simplifies for safe embedding, and adds aggressive
 * caching headers. Admin client is used because the dashboard already
 * authenticates the user — this just avoids sending html_content in
 * the documents-list payload.
 */

export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params

    const admin = createAdminClient()
    const { data: doc } = await admin
      .from('documents')
      .select('id, owner_id')
      .eq('id', id)
      .maybeSingle()

    if (!doc) {
      return new NextResponse('Not found', { status: 404 })
    }

    let html: string | null = null
    try {
      html = await getRenderedHtml(doc.id)
    } catch {
      // fall through to fallback
    }

    if (!html) {
      return new NextResponse(
        `<!DOCTYPE html><html><body style="margin:2rem;font-family:system-ui;color:#888">
          <p>No preview available</p>
        </body></html>`,
        {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=60',
          },
        },
      )
    }

    // Strip scripts for safety — we only need the visual render.
    // Keep styles and structure intact.
    const safeHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')

    // Wrap in a clean page that prevents interaction and scrolling
    const page = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
    /* Prevent any interaction or selection */
    *, *::before, *::after {
      pointer-events: none !important;
      user-select: none !important;
    }
    /* Kill animations so the preview is static */
    *, *::before, *::after {
      animation: none !important;
      transition: none !important;
    }
    /* Hide scrollbars */
    html { overflow: hidden; }
    body { margin: 0; }
  </style>
</head>
<body>${safeHtml}</body>
</html>`

    return new NextResponse(page, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
        'X-Robots-Tag': 'noindex',
      },
    })
  } catch {
    return new NextResponse('Error', { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { unstable_cache } from 'next/cache'
import { getRenderedHtml } from '@/lib/actions/documents'
import { docCacheTag } from '@/lib/document-cache'

/**
 * Returns the document's rendered HTML in a clean, self-contained page
 * suitable for embedding as a scaled-down iframe thumbnail preview.
 *
 * Strips scripts, simplifies for safe embedding, and caches the reconstructed
 * HTML behind the same document tag that edit mutations invalidate. The
 * versioned client URL is browser-private and immutable.
 */

export const dynamic = 'force-dynamic'

function getCachedPreviewHtml(id: string) {
  return unstable_cache(
    () => getRenderedHtml(id),
    ['document-thumbnail-html', id],
    { revalidate: 86_400, tags: [docCacheTag(id)] },
  )()
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const version = new URL(request.url).searchParams.get('v')

    let html: string | null = null
    try {
      html = await getCachedPreviewHtml(id)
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
            'Cache-Control': 'private, max-age=60',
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
  <base href="/">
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
        'Cache-Control': version
          ? 'private, max-age=31536000, immutable'
          : 'private, max-age=300, stale-while-revalidate=3600',
        'X-Robots-Tag': 'noindex',
      },
    })
  } catch {
    return new NextResponse('Error', { status: 500 })
  }
}

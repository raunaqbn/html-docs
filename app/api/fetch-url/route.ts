import { NextRequest, NextResponse } from 'next/server'

// Pages larger than this tend to time out or blow up the parser. Keeping
// this modest also keeps Vercel serverless function memory in check.
const MAX_HTML_BYTES = 400 * 1024 // 400 KB

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get('url')

  if (!url) {
    return NextResponse.json({ error: 'URL is required' }, { status: 400 })
  }

  try {
    // Validate URL
    const parsedUrl = new URL(url)

    // Only allow http and https
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return NextResponse.json({ error: 'Invalid URL protocol' }, { status: 400 })
    }

    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HTMLEditor/1.0)',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      redirect: 'follow',
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    const contentType = response.headers.get('content-type') || ''

    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
      return NextResponse.json({ error: 'URL does not return HTML content' }, { status: 400 })
    }

    // Check Content-Length header first for an early bail-out
    const contentLength = Number(response.headers.get('content-length') || 0)
    if (contentLength > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: 'This page is too large to import via URL (max 400 KB). Try uploading the HTML file directly instead.' },
        { status: 413 },
      )
    }

    const html = await response.text()

    if (html.length > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: 'This page is too large to import via URL (max 400 KB). Try uploading the HTML file directly instead.' },
        { status: 413 },
      )
    }

    return NextResponse.json({ html })
  } catch (error) {
    console.error('Failed to fetch URL:', error)
    return NextResponse.json(
      { error: 'Failed to fetch URL. The website may be blocking requests.' },
      { status: 500 }
    )
  }
}

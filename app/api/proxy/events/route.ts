import { NextRequest, NextResponse } from 'next/server'

/**
 * Server-side events proxy for hosted sites.
 *
 * Proxies Ticketmaster Discovery API requests, keeping the API key
 * server-side. The client-side page calls this endpoint with search
 * parameters, and we forward them to Ticketmaster with our key.
 *
 * Usage:
 *   GET /api/proxy/events?dmaId=382&classificationName=music&size=200&page=0&sort=date,asc
 *   GET /api/proxy/events?keyword=Drake&dmaId=382&classificationName=music
 *
 * Supported params (forwarded to TM Discovery API):
 *   keyword, classificationName, dmaId, stateCode, city,
 *   startDateTime, endDateTime, size (max 200), page, sort,
 *   venueId, attractionId, segmentId, genreId, subGenreId
 */

const TM_BASE = 'https://app.ticketmaster.com/discovery/v2/events.json'
const CACHE_SECONDS = 300 // 5 min cache - events don't change rapidly

const ALLOWED_PARAMS = new Set([
  'keyword', 'classificationName', 'dmaId', 'stateCode', 'city',
  'startDateTime', 'endDateTime', 'size', 'page', 'sort',
  'venueId', 'attractionId', 'segmentId', 'genreId', 'subGenreId',
  'countryCode', 'postalCode', 'latlong', 'radius', 'unit',
  'source', 'locale',
])

export async function GET(request: NextRequest) {
  const apiKey = process.env.TICKETMASTER_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Events proxy not configured. Set TICKETMASTER_API_KEY environment variable.' },
      { status: 503, headers: corsHeaders() },
    )
  }

  const { searchParams } = new URL(request.url)
  const tmUrl = new URL(TM_BASE)
  tmUrl.searchParams.set('apikey', apiKey)

  // Forward allowed params
  for (const [key, value] of searchParams.entries()) {
    if (ALLOWED_PARAMS.has(key) && value) {
      tmUrl.searchParams.set(key, value)
    }
  }

  // Defaults
  if (!searchParams.has('countryCode')) {
    tmUrl.searchParams.set('countryCode', 'US')
  }
  if (!searchParams.has('size')) {
    tmUrl.searchParams.set('size', '200')
  }

  try {
    const response = await fetch(tmUrl.toString(), {
      headers: { 'User-Agent': 'HTMLDocs/1.0' },
      next: { revalidate: CACHE_SECONDS },
    })

    if (!response.ok) {
      const text = await response.text()
      console.error('[proxy/events] TM API error:', response.status, text)
      return NextResponse.json(
        { error: `Ticketmaster API error: ${response.status}` },
        { status: response.status, headers: corsHeaders() },
      )
    }

    const data = await response.json()
    return NextResponse.json(data, {
      status: 200,
      headers: {
        ...corsHeaders(),
        'Cache-Control': `public, max-age=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS * 2}`,
      },
    })
  } catch (error) {
    console.error('[proxy/events] Error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500, headers: corsHeaders() },
    )
  }
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders() })
}

function corsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  }
}

import { NextRequest, NextResponse } from 'next/server'

/**
 * Server-side stock data proxy for hosted sites.
 *
 * Solves the CORS problem: Yahoo Finance (and most financial APIs) don't
 * send Access-Control-Allow-Origin headers, so browser-side fetch from
 * hosted pages at html-docs.com is blocked. This route fetches server-side
 * and returns the data with proper CORS headers.
 *
 * Usage:
 *   GET /api/proxy/stock?symbols=NVDA,AMD,TSLA
 *   GET /api/proxy/stock?symbols=NVDA&range=5d&interval=1d
 *
 * Returns JSON with quote data for each symbol.
 */

const ALLOWED_SYMBOLS = /^[A-Z0-9.^=]{1,10}$/
const MAX_SYMBOLS = 20
const CACHE_SECONDS = 30 // Cache for 30 seconds

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const symbolsParam = searchParams.get('symbols')
  const range = searchParams.get('range') || '1d'
  const interval = searchParams.get('interval') || '5m'

  if (!symbolsParam) {
    return NextResponse.json(
      { error: 'Missing required "symbols" parameter' },
      { status: 400, headers: corsHeaders() },
    )
  }

  const symbols = symbolsParam
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => ALLOWED_SYMBOLS.test(s))
    .slice(0, MAX_SYMBOLS)

  if (symbols.length === 0) {
    return NextResponse.json(
      { error: 'No valid symbols provided' },
      { status: 400, headers: corsHeaders() },
    )
  }

  // Allowed ranges and intervals to prevent abuse
  const allowedRanges = ['1d', '5d', '1mo', '3mo', '6mo', '1y', '5y', 'max']
  const allowedIntervals = ['1m', '2m', '5m', '15m', '30m', '60m', '1h', '1d', '5d', '1wk', '1mo']
  const safeRange = allowedRanges.includes(range) ? range : '1d'
  const safeInterval = allowedIntervals.includes(interval) ? interval : '5m'

  try {
    const results = await Promise.allSettled(
      symbols.map(async (symbol) => {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${safeInterval}&range=${safeRange}`
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs/1.0)',
          },
          next: { revalidate: CACHE_SECONDS },
        })
        if (!response.ok) {
          throw new Error(`Yahoo Finance returned ${response.status} for ${symbol}`)
        }
        const data = await response.json()
        return { symbol, data }
      }),
    )

    const quotes: Record<string, unknown> = {}
    const errors: string[] = []

    for (const result of results) {
      if (result.status === 'fulfilled') {
        const { symbol, data } = result.value
        quotes[symbol] = data
      } else {
        errors.push(result.reason?.message || 'Unknown error')
      }
    }

    return NextResponse.json(
      { quotes, errors: errors.length > 0 ? errors : undefined },
      {
        status: 200,
        headers: {
          ...corsHeaders(),
          'Cache-Control': `public, max-age=${CACHE_SECONDS}, stale-while-revalidate=${CACHE_SECONDS * 2}`,
        },
      },
    )
  } catch (error) {
    console.error('[proxy/stock] Error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch stock data' },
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

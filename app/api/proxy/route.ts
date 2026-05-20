import { NextRequest, NextResponse } from 'next/server'

/**
 * General-purpose forward proxy for hosted sites.
 *
 * Solves the CORS problem for dashboards and interactive sites hosted on
 * html-docs.com: most external APIs don't send Access-Control-Allow-Origin
 * headers, so browser-side fetch from /site/<slug> pages is blocked.
 *
 * This route fetches the target URL server-side and returns the response
 * with proper CORS headers.
 *
 * Usage:
 *   GET /api/proxy?url=https://api.example.com/data
 *
 * Security:
 *   - GET only (no POST/PUT/DELETE through the proxy)
 *   - Blocked domains: private IPs, cloud metadata, auth providers, self
 *   - Rate limited: 100 requests/min per IP
 *   - Max response: 10 MB
 *   - 10s timeout
 *   - Sensitive headers stripped
 */

// ── Rate limiter (in-memory, per-serverless-instance) ─────────────

interface RateBucket {
  count: number
  resetAt: number
}

const rateLimitMap = new Map<string, RateBucket>()
const RATE_LIMIT = 100 // requests per window
const RATE_WINDOW_MS = 60_000 // 1 minute

// Periodic cleanup every 5 minutes
let lastCleanup = Date.now()
function cleanupStaleEntries() {
  const now = Date.now()
  if (now - lastCleanup < 300_000) return
  lastCleanup = now
  for (const [key, bucket] of rateLimitMap) {
    if (now > bucket.resetAt) rateLimitMap.delete(key)
  }
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfter?: number } {
  cleanupStaleEntries()
  const now = Date.now()
  const bucket = rateLimitMap.get(ip)

  if (!bucket || now > bucket.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return { allowed: true }
  }

  bucket.count++
  if (bucket.count > RATE_LIMIT) {
    const retryAfter = Math.ceil((bucket.resetAt - now) / 1000)
    return { allowed: false, retryAfter }
  }

  return { allowed: true }
}

// ── Blocked domains & IPs ─────────────────────────────────────────

const BLOCKED_DOMAIN_PATTERNS = [
  // Auth providers
  /^accounts\.google\.com$/i,
  /^login\.microsoftonline\.com$/i,
  /^.*\.auth0\.com$/i,
  /^cognito-idp\..*\.amazonaws\.com$/i,
  /^appleid\.apple\.com$/i,
  /^github\.com$/i,
  /^oauth\..*$/i,

  // Cloud metadata endpoints
  /^169\.254\.169\.254$/,
  /^metadata\.google\.internal$/,

  // Self (prevent loops)
  /^(www\.)?html-docs\.com$/i,
  /^localhost$/i,
  /^127\.\d+\.\d+\.\d+$/,

  // Private IP ranges
  /^10\.\d+\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^169\.254\.\d+\.\d+$/,
  /^0\.0\.0\.0$/,

  // Internal hostnames
  /^.*\.internal$/i,
  /^.*\.local$/i,
  /^.*\.localhost$/i,
]

function isDomainBlocked(hostname: string): boolean {
  return BLOCKED_DOMAIN_PATTERNS.some((pattern) => pattern.test(hostname))
}

// ── Safe domains list (for reference / documentation) ─────────────
// The proxy uses a BLOCKLIST approach (block bad, allow everything else).
// These are known-safe domains that cover common dashboard use cases:
//
// Financial data:
//   query1.finance.yahoo.com, query2.finance.yahoo.com,
//   finnhub.io, api.twelvedata.com, www.alphavantage.co,
//   financialmodelingprep.com, api.polygon.io, api.tiingo.com,
//   api.marketstack.com, api.stockdata.org
//
// Weather:
//   api.openweathermap.org, api.weatherapi.com, api.open-meteo.com
//
// General data:
//   api.github.com, api.coingecko.com, api.coinmarketcap.com,
//   api.exchangerate-api.com, restcountries.com,
//   jsonplaceholder.typicode.com, dummyjson.com
//
// News & content:
//   newsapi.org, gnews.io, api.nytimes.com, api.rss2json.com,
//   hacker-news.firebaseio.com
//
// AI & ML:
//   api.openai.com, api.anthropic.com, api.replicate.com
//
// Maps & geo:
//   api.mapbox.com, nominatim.openstreetmap.org,
//   geocoding-api.open-meteo.com
//
// Sports:
//   site.api.espn.com, api-football-v1.p.rapidapi.com

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024 // 10 MB
const FETCH_TIMEOUT_MS = 10_000 // 10 seconds

// ── Headers to strip from outgoing proxy request ──────────────────

const STRIP_REQUEST_HEADERS = new Set([
  'cookie',
  'authorization',
  'x-api-key',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'host',
  'referer',
  'origin',
])

// ── Main handler ──────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  // Extract client IP for rate limiting
  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'

  // Rate limit check
  const rateCheck = checkRateLimit(ip)
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Try again shortly.' },
      {
        status: 429,
        headers: {
          ...corsHeaders(),
          'Retry-After': String(rateCheck.retryAfter || 60),
        },
      },
    )
  }

  // Extract and validate target URL
  const targetUrl = request.nextUrl.searchParams.get('url')
  if (!targetUrl) {
    return NextResponse.json(
      {
        error: 'Missing required "url" parameter.',
        usage: 'GET /api/proxy?url=https://api.example.com/data',
      },
      { status: 400, headers: corsHeaders() },
    )
  }

  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return NextResponse.json(
      { error: 'Invalid URL.' },
      { status: 400, headers: corsHeaders() },
    )
  }

  // Only allow http(s)
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return NextResponse.json(
      { error: 'Only HTTP and HTTPS URLs are supported.' },
      { status: 400, headers: corsHeaders() },
    )
  }

  // Check blocked domains
  if (isDomainBlocked(parsed.hostname)) {
    return NextResponse.json(
      { error: 'This domain is not allowed through the proxy.' },
      { status: 403, headers: corsHeaders() },
    )
  }

  try {
    // Build safe headers for the outgoing request
    const safeHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (compatible; HTMLDocs-Proxy/1.0)',
      Accept: request.headers.get('accept') || '*/*',
    }

    // Forward accept-language if present
    const acceptLang = request.headers.get('accept-language')
    if (acceptLang) safeHeaders['Accept-Language'] = acceptLang

    // Fetch with timeout
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

    let response: Response
    try {
      response = await fetch(targetUrl, {
        method: 'GET',
        headers: safeHeaders,
        signal: controller.signal,
        redirect: 'follow',
      })
    } finally {
      clearTimeout(timeout)
    }

    // Check response size via Content-Length header
    const contentLength = response.headers.get('content-length')
    if (contentLength && parseInt(contentLength, 10) > MAX_RESPONSE_BYTES) {
      return NextResponse.json(
        { error: 'Response too large (max 10 MB).' },
        { status: 413, headers: corsHeaders() },
      )
    }

    // Read the body with size guard
    const chunks: Uint8Array[] = []
    let totalBytes = 0

    if (response.body) {
      const reader = response.body.getReader()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        totalBytes += value.byteLength
        if (totalBytes > MAX_RESPONSE_BYTES) {
          reader.cancel()
          return NextResponse.json(
            { error: 'Response too large (max 10 MB).' },
            { status: 413, headers: corsHeaders() },
          )
        }
        chunks.push(value)
      }
    }

    // Combine chunks
    const body = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      body.set(chunk, offset)
      offset += chunk.byteLength
    }

    // Build response headers
    const responseHeaders: Record<string, string> = {
      ...corsHeaders(),
      'X-Proxied-By': 'html-docs',
      'X-Proxy-Status': String(response.status),
    }

    // Forward content-type
    const contentType = response.headers.get('content-type')
    if (contentType) responseHeaders['Content-Type'] = contentType

    // Cache control: cache successful responses for 60s
    if (response.ok) {
      responseHeaders['Cache-Control'] =
        'public, max-age=60, stale-while-revalidate=120'
    }

    return new NextResponse(body, {
      status: response.status,
      headers: responseHeaders,
    })
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Proxy fetch failed'

    if (message.includes('abort')) {
      return NextResponse.json(
        { error: 'Request timed out (10s limit).' },
        { status: 504, headers: corsHeaders() },
      )
    }

    console.error('[proxy] Error fetching:', targetUrl, message)
    return NextResponse.json(
      { error: 'Failed to fetch the target URL.' },
      { status: 502, headers: corsHeaders() },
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
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createPublicHtmlDocsMcpServer } from '@/lib/mcp/public-server'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

function corsHeaders(): HeadersInit {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID',
    'Access-Control-Expose-Headers': 'MCP-Session-Id, MCP-Protocol-Version',
    'Cache-Control': 'no-store',
  }
}

function clientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = forwarded || req.headers.get('x-real-ip')?.trim() || 'unknown'
  return `mcp-public:${ip}`
}

async function handle(req: NextRequest): Promise<Response> {
  let kind: 'read' | 'write' = 'read'
  if (req.method === 'POST') {
    const rpc = (await req.clone().json().catch(() => null)) as
      | { method?: string; params?: { name?: string } }
      | null
    if (rpc?.method === 'tools/call' && rpc.params?.name === 'create_document') {
      kind = 'write'
    }
  }

  pruneRateLimitBuckets()
  const limited = checkRateLimit(clientKey(req), kind)
  if (!limited.ok) {
    return NextResponse.json(
      { error: 'rate_limited', error_description: 'Slow down and retry.' },
      {
        status: 429,
        headers: { ...corsHeaders(), 'Retry-After': String(limited.retryAfter) },
      },
    )
  }

  const server = createPublicHtmlDocsMcpServer(req)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  const response = await transport.handleRequest(req)
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(corsHeaders())) {
    if (typeof value === 'string') headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export async function POST(req: NextRequest) {
  return handle(req)
}

export async function GET(req: NextRequest) {
  return handle(req)
}

export async function DELETE(req: NextRequest) {
  return handle(req)
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() })
}

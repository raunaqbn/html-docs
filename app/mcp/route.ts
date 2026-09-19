import { NextRequest, NextResponse } from 'next/server'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createAdminClient } from '@/lib/supabase/admin'
import { resolveBearerPrincipal } from '@/app/api/v1/_auth'
import { createHtmlDocsMcpServer } from '@/lib/mcp/server'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

function publicBase(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  if (configured) return configured
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
  const proto = req.headers.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https')
  return `${proto}://${host}`
}

function allowedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return true
  const configured = (process.env.MCP_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const defaults = [
    'https://claude.ai',
    'https://claude.com',
    'https://chatgpt.com',
    'https://chat.openai.com',
  ]
  if (process.env.NODE_ENV !== 'production') {
    defaults.push('http://localhost:3000', 'http://127.0.0.1:3000')
  }
  return new Set([...defaults, ...configured]).has(origin)
}

function corsHeaders(req: NextRequest): HeadersInit {
  const origin = req.headers.get('origin')
  return {
    ...(origin && allowedOrigin(req) ? { 'Access-Control-Allow-Origin': origin } : {}),
    Vary: 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID',
    'Access-Control-Expose-Headers': 'MCP-Session-Id, MCP-Protocol-Version',
  }
}

function unauthorized(
  req: NextRequest,
  detail =
    'Connect HTML Docs with OAuth before using MCP tools. Authentication is required to create private documents and receive their HTML Docs URLs; publication is not required.',
) {
  const metadataUrl = `${publicBase(req)}/.well-known/oauth-protected-resource`
  return NextResponse.json(
    { error: 'unauthorized', error_description: detail },
    {
      status: 401,
      headers: {
        ...corsHeaders(req),
        'WWW-Authenticate': `Bearer resource_metadata="${metadataUrl}"`,
      },
    },
  )
}

function insufficientScope(req: NextRequest, scope: string) {
  const metadataUrl = `${publicBase(req)}/.well-known/oauth-protected-resource`
  return NextResponse.json(
    { error: 'insufficient_scope', error_description: `The ${scope} scope is required.` },
    {
      status: 403,
      headers: {
        ...corsHeaders(req),
        'WWW-Authenticate': `Bearer resource_metadata="${metadataUrl}", error="insufficient_scope", scope="${scope}"`,
      },
    },
  )
}

async function handle(req: NextRequest): Promise<Response> {
  if (!allowedOrigin(req)) {
    return NextResponse.json(
      { error: 'forbidden', error_description: 'Origin is not allowed.' },
      { status: 403, headers: corsHeaders(req) },
    )
  }

  const match = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  const bearer = match?.[1]?.trim()
  if (!bearer) return unauthorized(req)

  const principal = await resolveBearerPrincipal(createAdminClient(), req, bearer)
  if (!principal.ok) {
    return unauthorized(
      req,
      `${principal.error} Reconnect the HTML Docs MCP with OAuth before retrying private document creation.`,
    )
  }

  pruneRateLimitBuckets()
  let kind: 'read' | 'write' = 'read'
  if (req.method === 'POST') {
    const rpc = (await req.clone().json().catch(() => null)) as
      | { method?: string; params?: { name?: string } }
      | null
    const writeTools = new Set([
      'update_document_sharing',
      'create_document',
      'create_meeting_document',
      'update_block',
      'add_comment',
      'restore_version',
    ])
    if (rpc?.method === 'tools/call' && rpc.params?.name && writeTools.has(rpc.params.name)) {
      kind = 'write'
    }
  }
  const requiredScope = kind === 'write' ? 'documents:write' : 'documents:read'
  if (principal.oauthScopes && !principal.oauthScopes.includes(requiredScope)) {
    return insufficientScope(req, requiredScope)
  }
  const limited = checkRateLimit(`mcp:${principal.credentialId}`, kind)
  if (!limited.ok) {
    return NextResponse.json(
      { error: 'rate_limited', error_description: 'Slow down and retry.' },
      {
        status: 429,
        headers: { ...corsHeaders(req), 'Retry-After': String(limited.retryAfter) },
      },
    )
  }

  const server = createHtmlDocsMcpServer(req)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  const response = await transport.handleRequest(req)
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(corsHeaders(req))) {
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

export async function OPTIONS(req: NextRequest) {
  if (!allowedOrigin(req)) return new Response(null, { status: 403 })
  return new Response(null, { status: 204, headers: corsHeaders(req) })
}

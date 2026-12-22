/**
 * GET /api/v1/search — full-text search.
 *
 *   ?site=<slug>&q=…   Search one published site's pages. Public for
 *                      access='public' sites (this powers the search box
 *                      in the injected site chrome); private (wiki-mode)
 *                      sites require a session with a folder role — the
 *                      same gate the serving route applies.
 *   ?q=… (agent key)   Workspace search across every doc the key's user
 *                      owns (title + body).
 *   ?workspace=<slug>  Hybrid semantic search across every doc in a shared
 *      &q=… (agent key) workspace the key's user belongs to (member or verified
 *                      domain). Agentic knowledge search over the team's docs.
 *
 * Results: [{ document_id, title, url, snippet, snippet_text, score }].
 * snippet contains <b> match markers from ts_headline; snippet_text is
 * plain text. Backed by the search_pages RPC (scripts/sql/search_fts.sql);
 * returns empty results if the migration isn't applied.
 */

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { folderRoleForUser } from '@/lib/access/folder-access'
import { workspaceRoleForUser } from '@/lib/access/workspace-access'
import { getSiteBySlugOps } from '@/lib/site-ops'
import { retrieve } from '@/lib/search/retrieve'
import { durableRateLimit } from '@/lib/rate-limit-durable'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const q = (url.searchParams.get('q') ?? '').trim()
  const siteSlug = url.searchParams.get('site')

  if (q.length < 2) {
    return NextResponse.json({ results: [] })
  }
  if (q.length > 200) {
    return jsonError(400, 'Query too long.')
  }

  // ── Site-scoped search ──────────────────────────────────────────────
  if (siteSlug) {
    // Anonymous callers are rate-limited by IP (the in-memory limiter is
    // per-instance — acceptable for search; the ask endpoint uses a
    // durable counter).
    const ip =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'anon'
    const limit = checkRateLimit(`search:${ip}`, 'read')
    if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

    const admin = createAdminClient()
    const site = await getSiteBySlugOps(admin, siteSlug).catch(() => null)
    if (!site || !site.published_at) return jsonError(404, 'Site not found.')

    if (site.access === 'private') {
      const userClient = await createClient()
      const {
        data: { user },
      } = await userClient.auth.getUser()
      const role = user
        ? await folderRoleForUser(admin, {
            userId: user.id,
            email: user.email,
            folderId: site.folder_id,
          })
        : null
      if (!role) return jsonError(403, 'This site is private.')
    }

    const results = await retrieve(
      { kind: 'site', siteId: site.id, siteSlug: site.slug },
      q,
      12,
    )
    return NextResponse.json(
      { results: results.map(serialize) },
      {
        headers:
          site.access === 'private'
            ? { 'Cache-Control': 'private, no-store' }
            : { 'Cache-Control': 'public, no-cache, must-revalidate' },
      },
    )
  }

  // ── Org workspace search (agent key + membership) ──────────────────
  // ?workspace=<slug> → hybrid semantic search across every doc in a shared
  // workspace the key's user belongs to (explicit member or verified domain).
  const workspaceSlug = url.searchParams.get('workspace')
  if (workspaceSlug) {
    const wsAuth = await resolveAccountAuth(req)
    if (!wsAuth.ok) {
      return jsonError(wsAuth.status, 'Workspace search requires an agent key.')
    }
    // Durable (cross-instance) limit — this is an account-wide org endpoint,
    // so the per-instance in-memory limiter isn't enough. 600/min per key.
    const wsLimit = await durableRateLimit(`ws-search:${wsAuth.credentialId}`, 600, 60)
    if (!wsLimit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

    const admin = createAdminClient()
    const { data: ws } = await admin
      .from('workspaces')
      .select('id')
      .eq('slug', workspaceSlug)
      .maybeSingle()
    if (!ws) return jsonError(404, 'Workspace not found.')

    // Membership chokepoint — resolve the key owner's email for domain/email match.
    const { data: keyUser } = await admin
      .from('users')
      .select('email')
      .eq('id', wsAuth.userId)
      .maybeSingle()
    const role = await workspaceRoleForUser(admin, {
      userId: wsAuth.userId,
      email: keyUser?.email ?? null,
      workspaceId: ws.id,
      allowServiceCredential: true,
    })
    if (!role) return jsonError(403, 'Not a member of this workspace.')

    const results = await retrieve({ kind: 'workspace-org', workspaceId: ws.id }, q, 20)
    return NextResponse.json(
      { results: results.map(serialize) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  }

  // ── Workspace search (agent key) ───────────────────────────────────
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) {
    return jsonError(
      auth.status,
      'Workspace search requires an agent key; site search requires ?site=<slug>.',
    )
  }
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) return jsonError(429, 'Rate limit exceeded. Retry shortly.')

  const results = await retrieve({ kind: 'workspace', ownerId: auth.userId }, q, 20)
  return NextResponse.json({ results: results.map(serialize) }, { headers: { 'Cache-Control': 'private, no-store' } })
}

function serialize(r: {
  documentId: string
  title: string
  url: string
  snippet: string
  score: number
}) {
  return {
    document_id: r.documentId,
    title: r.title,
    url: r.url,
    snippet: r.snippet,
    snippet_text: r.snippet.replace(/<\/?b>/g, ''),
    score: r.score,
  }
}

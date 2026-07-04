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
import { getSiteBySlugOps } from '@/lib/site-ops'
import { retrieve } from '@/lib/search/retrieve'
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
            : { 'Cache-Control': 'public, max-age=30' },
      },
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
  return NextResponse.json({ results: results.map(serialize) })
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

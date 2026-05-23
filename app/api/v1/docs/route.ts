import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import { parseDocPayload, buildDocUrl } from './_shared'
import { USAGE } from '../_usage'
import { validateSlug, suggestSlugFromTitle } from '@/lib/actions/publish'
import { getShareBaseUrl } from '@/lib/share-url'

/**
 * Agent-facing document API — create endpoint.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a hosted page
 * with a live URL at `/site/<slug>` in one call.
 *
 * The response returns:
 *   - `url`     — the hosted page URL (`/site/<slug>`), raw HTML, no editor chrome
 *   - `editUrl` — the editor URL (`/d/<id>?token=...`) for converting to editable doc
 *   - `slug`    — the published slug
 *   - `token`   — share token for later API updates
 *
 * Auth modes:
 *   1. **No auth** — anonymous publish. Creates an unlisted doc, auto-publishes
 *      at a random slug. Returns a `token` for later updates.
 *   2. **Agent API key** — `Authorization: Bearer hdk_…` (or `x-api-key`).
 *      Creates a private doc owned by the key's account. Publishes at a slug
 *      derived from the title (or custom via `?slug=` / `X-Slug` header).
 *
 * Inline `<script>` tags are PRESERVED — agents building dashboards,
 * interactive sites, and JS-driven apps need their scripts to survive.
 */

export async function GET() {
  return NextResponse.json(USAGE)
}

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    const admin = createAdminClient()

    // ── Resolve optional agent-key auth ────────────────────────────
    let userId: string | null = null
    const bearerKey = extractBearerKey(req)
    if (bearerKey) {
      const { data: keyRow } = await admin
        .from('agent_api_keys')
        .select('id, user_id, revoked_at')
        .eq('key_hash', hashApiKey(bearerKey))
        .maybeSingle()

      if (!keyRow || keyRow.revoked_at) {
        return NextResponse.json(
          { error: 'Invalid or revoked agent key.' },
          { status: 403 },
        )
      }

      userId = keyRow.user_id

      // Best-effort usage timestamp.
      void admin
        .from('agent_api_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', keyRow.id)
    }

    // ── Create the document ────────────────────────────────────────
    const doc = await createDocumentFromApi(
      admin,
      payload.html,
      payload.title,
      userId,
    )

    // ── Auto-publish at /site/<slug> ───────────────────────────────
    // Resolve the slug: explicit ?slug= / X-Slug header wins, then
    // derive from title (authenticated) or generate random (anonymous).
    const slug = await resolveSlug(req, admin, payload.title, doc.id)

    const now = new Date().toISOString()
    const publishFields: Record<string, unknown> = {
      published_slug: slug,
      published_at: now,
      updated_at: now,
    }

    // Apply artifact metadata if provided
    const { artifactMeta } = payload
    if (artifactMeta.shareToArtifacts) {
      publishFields.shared_to_articles = true
    }
    if (artifactMeta.authorName) {
      publishFields.custom_author_name = artifactMeta.authorName
    }
    if (artifactMeta.tags.length > 0) {
      publishFields.article_tags = artifactMeta.tags
    }

    const { error: publishError } = await admin
      .from('documents')
      .update(publishFields)
      .eq('id', doc.id)

    if (publishError) {
      // If publishing fails (e.g. slug conflict), the doc is still
      // created — return the edit URL so the agent can still use it.
      // Don't fail the whole request over a slug issue.
      console.error('[v1/docs] auto-publish failed:', publishError)

      const editUrl = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)
      const response: Record<string, unknown> = {
        id: doc.id,
        url: editUrl,
        editUrl,
        token: doc.shareToken,
        publish_error: 'Failed to auto-publish. The document was created but not hosted. Try updating with a different slug.',
      }
      if (userId) {
        response.owned = true
        response.visibility = doc.visibility
      }
      return NextResponse.json(response, { status: 201 })
    }

    // Build response URLs
    const base = getShareBaseUrl() || inferBaseUrl(req)
    const siteUrl = `${base}/site/${slug}`
    const editUrl = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)

    const response: Record<string, unknown> = {
      id: doc.id,
      url: siteUrl,
      slug,
      editUrl,
      token: doc.shareToken,
    }

    if (artifactMeta.shareToArtifacts) {
      response.shared_to_artifacts = true
      response.artifacts_url = `${base}/artifacts`
      if (artifactMeta.authorName) response.author_name = artifactMeta.authorName
    }

    if (userId) {
      response.owned = true
      response.visibility = doc.visibility
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    console.error('[v1/docs] create failed:', error)
    const message =
      error instanceof Error ? error.message : 'Failed to create document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/** Extract a bearer token from Authorization header or x-api-key. */
function extractBearerKey(req: NextRequest): string {
  const auth = req.headers.get('authorization') || ''
  const m = auth.match(/^Bearer\s+(.+)$/i)
  if (m) return m[1].trim()
  return (req.headers.get('x-api-key') || '').trim()
}

/** Infer the base URL from request headers when getShareBaseUrl() is empty. */
function inferBaseUrl(req: NextRequest): string {
  const proto = req.headers.get('x-forwarded-proto') || req.nextUrl.protocol.replace(':', '')
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || req.nextUrl.host
  return `${proto}://${host}`
}

/**
 * Resolve the publish slug for a new document.
 *
 * Priority:
 *   1. Explicit `?slug=` query param or `X-Slug` header (agent's choice)
 *   2. Derived from the document title (authenticated publishes)
 *   3. Random slug (anonymous publishes or when title derivation fails)
 *
 * For derived/random slugs, appends a short random suffix to avoid
 * collisions. For explicit slugs, validates and returns as-is (the DB
 * unique constraint catches any remaining conflicts).
 */
async function resolveSlug(
  req: NextRequest,
  admin: ReturnType<typeof createAdminClient>,
  title: string,
  docId: string,
): Promise<string> {
  // 1. Explicit slug from query param or header
  const explicitSlug =
    req.nextUrl.searchParams.get('slug')?.trim() ||
    req.headers.get('x-slug')?.trim() ||
    ''

  if (explicitSlug) {
    const validation = await validateSlug(explicitSlug)
    if (validation.ok) {
      // Check availability — if taken, fall through to suffix logic
      const { data: existing } = await admin
        .from('documents')
        .select('id')
        .eq('published_slug', validation.slug)
        .maybeSingle()
      if (!existing || existing.id === docId) {
        return validation.slug
      }
      // Slug taken — fall through to append suffix
      return await findAvailableSlug(admin, validation.slug)
    }
    // Invalid explicit slug — fall through to derived
  }

  // 2. Derive from title
  const suggested = await suggestSlugFromTitle(title || 'untitled')
  return await findAvailableSlug(admin, suggested)
}

/**
 * Append a short random suffix to a base slug and verify it's available.
 * Tries up to 5 times with increasing suffix length before falling back
 * to a fully random slug.
 */
async function findAvailableSlug(
  admin: ReturnType<typeof createAdminClient>,
  base: string,
): Promise<string> {
  // First try: base + 4-char hex suffix
  for (let attempt = 0; attempt < 5; attempt++) {
    const suffixLen = 4 + attempt // 4, 5, 6, 7, 8 chars
    const suffix = crypto.randomUUID().replace(/-/g, '').slice(0, suffixLen)
    const candidate = `${base}-${suffix}`.slice(0, 60) // respect max length

    const validation = await validateSlug(candidate)
    if (!validation.ok) continue

    const { data: existing } = await admin
      .from('documents')
      .select('id')
      .eq('published_slug', validation.slug)
      .maybeSingle()

    if (!existing) return validation.slug
  }

  // Fallback: fully random slug
  const fallback = `page-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
  return fallback
}

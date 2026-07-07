import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import { canPublishNewPage } from '@/lib/billing-ops'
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

export async function GET(req: NextRequest) {
  // If ?slug= is provided, look up the document by published slug
  const slug = req.nextUrl.searchParams.get('slug')?.trim()
  if (slug) {
    try {
      const admin = createAdminClient()
      const { data: doc } = await admin
        .from('documents')
        .select('id, title, published_slug, published_at, updated_at, visibility, share_token, share_code')
        .eq('published_slug', slug)
        .maybeSingle()

      if (!doc) {
        return NextResponse.json({ error: `No document found with slug "${slug}".` }, { status: 404 })
      }

      const base = getShareBaseUrl() || inferBaseUrl(req)
      return NextResponse.json({
        id: doc.id,
        title: doc.title,
        slug: doc.published_slug,
        url: `${base}/site/${doc.published_slug}`,
        editUrl: buildDocUrl(req, doc.id, doc.share_code, doc.share_token),
        token: doc.share_token,
        published_at: doc.published_at,
        updated_at: doc.updated_at,
      })
    } catch (error) {
      console.error('[v1/docs] slug lookup failed:', error)
      return NextResponse.json({ error: 'Failed to look up document.' }, { status: 500 })
    }
  }

  // With an agent key and no ?slug=, list the key owner's documents —
  // powers the desktop app's Cloud section (manual pull/push sync).
  const bearerKey = extractBearerKey(req)
  if (bearerKey) {
    try {
      const admin = createAdminClient()
      const { data: keyRow } = await admin
        .from('agent_api_keys')
        .select('id, user_id, revoked_at')
        .eq('key_hash', hashApiKey(bearerKey))
        .maybeSingle()

      if (!keyRow || keyRow.revoked_at) {
        return NextResponse.json({ error: 'Invalid or revoked agent key.' }, { status: 403 })
      }

      void admin
        .from('agent_api_keys')
        .update({ last_used_at: new Date().toISOString() })
        .eq('id', keyRow.id)

      const limit = Math.min(
        Math.max(parseInt(req.nextUrl.searchParams.get('limit') ?? '100', 10) || 100, 1),
        200,
      )
      const offset = Math.max(
        parseInt(req.nextUrl.searchParams.get('offset') ?? '0', 10) || 0,
        0,
      )

      const { data: docs, error } = await admin
        .from('documents')
        .select('id, title, updated_at, visibility, published_slug, share_token, folder_id')
        .eq('owner_id', keyRow.user_id)
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1)
      if (error) throw error

      return NextResponse.json({
        docs: (docs ?? []).map((d) => ({
          id: d.id,
          title: d.title,
          updated_at: d.updated_at,
          visibility: d.visibility,
          published_slug: d.published_slug,
          token: d.share_token,
          folder_id: d.folder_id ?? null,
        })),
        limit,
        offset,
      })
    } catch (error) {
      console.error('[v1/docs] list failed:', error)
      return NextResponse.json({ error: 'Failed to list documents.' }, { status: 500 })
    }
  }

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

    // ── Plan gate (before creation — no orphan docs) ───────────────
    // Keyless/anonymous publishes have no account to count against and
    // stay behind rate limits only.
    if (userId) {
      const gate = await canPublishNewPage(admin, userId)
      if (!gate.ok) {
        return NextResponse.json(
          {
            error: `Published page limit reached (${gate.used}/${gate.limit}). Upgrade to publish more pages.`,
            code: 'page_limit_reached',
            upgrade_url: `${req.nextUrl.origin}/pricing`,
          },
          { status: 402 },
        )
      }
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

    // Optional: file the new doc directly into a folder (agents only). The
    // caller must own the target folder. Accepts an `X-Folder-Id` header
    // or `?folder_id=` query param.
    const folderId =
      req.headers.get('x-folder-id')?.trim() ||
      req.nextUrl.searchParams.get('folder_id')?.trim() ||
      null
    if (folderId && userId) {
      const { data: folder } = await admin
        .from('folders')
        .select('id, owner_id')
        .eq('id', folderId)
        .maybeSingle()
      if (folder && folder.owner_id === userId) {
        publishFields.folder_id = folderId
      }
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


/**
 * PUT /api/v1/docs?slug=<slug>
 *
 * Update a published document by its slug. Agents know slugs — they're the
 * human-readable identifier in the URL. This resolves the slug to a doc ID
 * and performs the same content replacement as PUT /api/v1/docs/:id.
 *
 * Requires auth: agent API key (Authorization: Bearer) or doc token (x-doc-token).
 * Supports all the same artifact headers: X-Share-To-Artifacts, X-Author-Name, X-Article-Tags.
 */
export async function PUT(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug')?.trim()
  if (!slug) {
    return NextResponse.json(
      { error: 'PUT /api/v1/docs requires ?slug=<slug> to identify the document. Use POST to create a new doc.' },
      { status: 400 },
    )
  }

  try {
    const admin = createAdminClient()

    // Resolve slug → doc
    const { data: doc } = await admin
      .from('documents')
      .select('id, title, owner_id, published_slug, share_token, share_code')
      .eq('published_slug', slug)
      .maybeSingle()

    if (!doc) {
      return NextResponse.json({ error: `No document found with slug "${slug}".` }, { status: 404 })
    }

    // Auth check: agent API key must match the doc owner, or use doc token
    const bearerKey = extractBearerKey(req)
    const docToken = req.headers.get('x-doc-token')?.trim()
    let authorized = false

    if (bearerKey) {
      const { data: keyRow } = await admin
        .from('agent_api_keys')
        .select('user_id, revoked_at')
        .eq('key_hash', hashApiKey(bearerKey))
        .maybeSingle()

      if (keyRow && !keyRow.revoked_at && keyRow.user_id === doc.owner_id) {
        authorized = true
      }
    }

    if (!authorized && docToken && docToken === doc.share_token) {
      authorized = true
    }

    if (!authorized) {
      return NextResponse.json({ error: 'Unauthorized. Provide a valid API key or doc token.' }, { status: 403 })
    }

    // Parse the new content
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    // Update the document content
    const { error: updateError } = await admin
      .from('documents')
      .update({
        html_content: payload.html,
        title: payload.title || doc.title,
        updated_at: new Date().toISOString(),
      })
      .eq('id', doc.id)

    if (updateError) {
      console.error('[v1/docs] slug update content failed:', updateError)
      return NextResponse.json({ error: 'Failed to update document content.' }, { status: 500 })
    }

    // Apply artifact metadata
    const { artifactMeta } = payload
    const artifactFields: Record<string, unknown> = {}
    if (artifactMeta.shareToArtifacts) artifactFields.shared_to_articles = true
    if (artifactMeta.authorName) artifactFields.custom_author_name = artifactMeta.authorName
    if (artifactMeta.tags.length > 0) artifactFields.article_tags = artifactMeta.tags

    if (Object.keys(artifactFields).length > 0) {
      await admin.from('documents').update(artifactFields).eq('id', doc.id)
    }

    // Revalidate the site page cache
    const { revalidatePath } = await import('next/cache')
    revalidatePath(`/site/${slug}`)
    revalidatePath('/artifacts')

    const base = getShareBaseUrl() || inferBaseUrl(req)
    const response: Record<string, unknown> = {
      id: doc.id,
      url: `${base}/site/${slug}`,
      slug,
      editUrl: buildDocUrl(req, doc.id, doc.share_code, doc.share_token),
      token: doc.share_token,
      updated: true,
    }

    if (artifactMeta.shareToArtifacts) {
      response.shared_to_artifacts = true
      response.artifacts_url = `${base}/artifacts`
    }

    return NextResponse.json(response, { status: 200 })
  } catch (error) {
    console.error('[v1/docs] slug update failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

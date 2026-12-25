import { recordCreation } from '@/lib/review-events'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { RegionPayloadError } from '@/lib/html-parser'
import { timedRead } from '../_read'
import { apiActor, resolveBearerPrincipal } from '../_auth'
import {
  createDocumentFromApi,
  replaceDocumentContent,
  DocumentRevisionConflictError,
  type SnapshotAuthor,
} from '@/lib/document-api-ops'
import { parseDocPayload, buildDocUrl } from './_shared'
import { USAGE } from '../_usage'
import { getShareBaseUrl } from '@/lib/share-url'
import {
  refreshStructuredProjection,
  restoreStructuredContent,
} from '@/lib/structured-documents'
import { markdownToStructuredContent } from '@html-docs/editor/structured/markdown'

/**
 * Agent-facing document API — create endpoint.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a collaborative
 * document. It does not publish the document to a public `/site/<slug>` URL.
 *
 * The response returns:
 *   - `url`     — the document URL (`/s/<code>` or `/d/<id>?token=...`)
 *   - `editUrl` — compatibility alias for `url`
 *   - `token`   — share token for later API updates
 *
 * Auth modes:
 *   1. **No auth** — creates an anonymous, unlisted collaborative document and
 *      returns a `token` for later updates.
 *   2. **Agent API key** — `Authorization: Bearer hdk_…` (or `x-api-key`).
 *      Creates a private document owned by the key's account.
 *
 * Inline `<script>` tags are PRESERVED — agents building dashboards,
 * interactive sites, and JS-driven apps need their scripts to survive.
 */

export async function GET(req: NextRequest) {
  return timedRead(req, signal => readDocuments(req, signal))
}

async function readDocuments(req: NextRequest, signal: AbortSignal) {
  // If ?slug= is provided, look up the document by published slug
  const slug = req.nextUrl.searchParams.get('slug')?.trim()
  if (slug) {
    try {
      const admin = createAdminClient(signal)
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

  // With an account credential (agent key or device session) and no
  // ?slug=, list the owner's documents — powers the desktop app's Cloud
  // section (manual pull/push sync).
  const bearerKey = extractBearerKey(req)
  if (bearerKey) {
    try {
      const admin = createAdminClient(signal)
      const principal = await resolveBearerPrincipal(admin, req, bearerKey)
      if (!principal.ok) {
        return NextResponse.json({ error: principal.error }, { status: principal.status })
      }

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
        .eq('owner_id', principal.userId)
        .order('updated_at', { ascending: false })
        .order('id')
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

    if (
      req.nextUrl.searchParams.has('slug') ||
      req.headers.has('x-slug') ||
      payload.artifactMeta.shareToArtifacts ||
      payload.artifactMeta.authorName ||
      payload.artifactMeta.tags.length > 0
    ) {
      return NextResponse.json(
        {
          error:
            'Public publishing is not available through the API. Create the document without a slug or publication metadata, then use the document settings if publication is required.',
        },
        { status: 400 },
      )
    }

    const admin = createAdminClient()

    // ── Resolve optional account auth (agent key or device session) ──
    let userId: string | null = null
    const bearerKey = extractBearerKey(req)
    if (bearerKey) {
      const principal = await resolveBearerPrincipal(admin, req, bearerKey)
      if (!principal.ok) {
        return NextResponse.json(
          { error: principal.error },
          { status: principal.status },
        )
      }
      userId = principal.userId
    }

    // ── Create the document ────────────────────────────────────────
    const doc = await createDocumentFromApi(
      admin,
      payload.html,
      payload.title,
      userId,
      {
        sourceFormat: payload.sourceFormat,
        sourceMarkdown: payload.sourceMarkdown,
      },
    )

    recordCreation(admin, userId, doc.id)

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
        await admin.from('documents').update({ folder_id: folderId }).eq('id', doc.id)
      }
    }

    // Return the collaborative document URL. Public publishing is a human-only
    // action available from the document's advanced settings.
    const editUrl = buildDocUrl(req, doc.id, doc.shareCode, doc.shareToken)

    const response: Record<string, unknown> = {
      id: doc.id,
      url: editUrl,
      editUrl,
      token: doc.shareToken,
      revision: doc.contentRevision,
      region_sync_engine: doc.regionSyncEngine,
      editor_engine:
        payload.sourceFormat === 'markdown' ? 'structured' : 'regions',
      source_format: payload.sourceFormat,
    }

    if (userId) {
      response.owned = true
      response.visibility = doc.visibility
    }

    return NextResponse.json(response, {
      status: 201,
      headers:
        doc.contentRevision !== null
          ? { ETag: `"${doc.contentRevision}"` }
          : undefined,
    })
  } catch (error) {
    if (error instanceof RegionPayloadError) {
      return NextResponse.json({ error: error.message }, { status: 422 })
    }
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
 * PUT /api/v1/docs?slug=<slug>
 *
 * Update a published document by its slug. Agents know slugs — they're the
 * human-readable identifier in the URL. This resolves the slug to a doc ID
 * and performs the same content replacement as PUT /api/v1/docs/:id.
 *
 * Requires auth: agent API key (Authorization: Bearer) or doc token (x-doc-token).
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
      .select('id, title, owner_id, published_slug, share_token, share_code, editor_engine, source_format')
      .eq('published_slug', slug)
      .maybeSingle()

    if (!doc) {
      return NextResponse.json({ error: `No document found with slug "${slug}".` }, { status: 404 })
    }

    // Auth check: account credential must match the doc owner, or use doc token
    const bearerKey = extractBearerKey(req)
    const docToken = req.headers.get('x-doc-token')?.trim()
    let authorized = false
    let snapshotAuthor: SnapshotAuthor = { name: 'Agent' }

    if (bearerKey) {
      const principal = await resolveBearerPrincipal(admin, req, bearerKey)
      if (principal.ok && principal.userId === doc.owner_id) {
        snapshotAuthor = apiActor(principal)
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
    if (
      payload.artifactMeta.shareToArtifacts ||
      payload.artifactMeta.authorName ||
      payload.artifactMeta.tags.length > 0
    ) {
      return NextResponse.json(
        {
          error:
            'Publication metadata is not available through the API. Manage publication from the document settings.',
        },
        { status: 400 },
      )
    }

    if (doc.editor_engine === 'structured') {
      if (payload.sourceFormat !== 'markdown' || !payload.sourceMarkdown) {
        return NextResponse.json(
          { error: 'Structured Markdown documents require a Markdown payload.' },
          { status: 400 },
        )
      }
      const projection = await refreshStructuredProjection(doc.id, {
        admin,
        requireCurrent: true,
      })
      if (!projection) throw new Error('Structured projection unavailable.')
      await restoreStructuredContent({
        documentId: doc.id,
        content: markdownToStructuredContent(payload.sourceMarkdown),
        theme: projection.theme,
        title: payload.title || doc.title,
        sourceFormat: 'markdown',
        sourceMarkdown: payload.sourceMarkdown,
        expectedContent: projection.content,
        admin,
      })
    } else {
      if (payload.sourceFormat === 'markdown') {
        return NextResponse.json(
          { error: 'Create a new Markdown document instead of replacing an HTML document in place.' },
          { status: 409 },
        )
      }
      await replaceDocumentContent(admin, doc.id, payload.html, payload.title || doc.title, {
        snapshotAuthor,
      })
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

    return NextResponse.json(response, { status: 200 })
  } catch (error) {
    if (error instanceof RegionPayloadError || error instanceof DocumentRevisionConflictError) {
      return NextResponse.json({ error: error.message }, {
        status: error instanceof RegionPayloadError ? 422 : 412,
      })
    }
    console.error('[v1/docs] slug update failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

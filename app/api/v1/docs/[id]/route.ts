import { NextRequest, NextResponse } from 'next/server'
import {
  replaceDocumentContent,
  snapshotDocumentVersion,
  fetchAllRegionsAdmin,
  DocumentRevisionConflictError,
} from '@/lib/document-api-ops'
import { guardDocRequest, jsonError } from '../../_helpers'
import { apiActor } from '../../_auth'
import { parseDocPayload, buildDocUrl } from '../_shared'
import { getShareBaseUrl } from '@/lib/share-url'
import { revalidateDocumentPaths } from '@/lib/document-cache'

/**
 * Agent-facing document read + update API.
 *
 * `GET  /api/v1/docs/:id` — read a doc's content, regions, and metadata.
 * `PUT  /api/v1/docs/:id` — replace a doc's content wholesale.
 * `PATCH` — alias of `PUT`.
 *
 * Auth (see app/api/v1/_auth.ts): either an agent API key
 * (`Authorization: Bearer hdk_…`) or a per-doc share token (`x-doc-token`
 * header / `?token=`). For a human-owned doc, a token write additionally
 * requires the owner to have enabled link editing.
 *
 * Stable `data-editable-region` / `data-hd-block-id` values preserve comment
 * anchors across a whole replace. Prefer targeted region/block PATCH calls
 * and send the GET response's ETag in If-Match for conflict-safe replacement.
 */

function etagForRevision(revision: number): string {
  return `"${revision}"`
}

function parseIfMatch(value: string | null): number | null | 'invalid' {
  if (value === null) return null
  const match = value.trim().match(/^(?:W\/)?["']?(\d+)["']?$/i)
  if (!match) return 'invalid'
  const revision = Number(match[1])
  return Number.isSafeInteger(revision) && revision > 0
    ? revision
    : 'invalid'
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'read')
    if ('error' in guard) return guard.error
    const { admin, document } = guard.ctx

    const { data: full } = await admin
      .from('documents')
      .select(
        'html_content, updated_at, content_revision, region_sync_engine',
      )
      .eq('id', id)
      .maybeSingle()
    if (!full) return jsonError(404, 'Document not found.')

    const regions = await fetchAllRegionsAdmin(admin, id)

    const revision = Number(full.content_revision)
    return NextResponse.json(
      {
        id,
        title: document.title,
        visibility: document.visibility,
        editor_engine:
          document.editor_engine === 'structured' ? 'structured' : 'regions',
        share_can_edit: Boolean(document.share_can_edit),
        html_content: full.html_content,
        regions,
        updated_at: full.updated_at,
        revision: Number.isSafeInteger(revision) ? revision : null,
        region_sync_engine:
          full.region_sync_engine === 'yjs' ? 'yjs' : 'legacy',
      },
      Number.isSafeInteger(revision)
        ? { headers: { ETag: etagForRevision(revision) } }
        : undefined,
    )
  } catch (error) {
    console.error('[v1/docs/:id] read failed:', error)
    return jsonError(500, 'Failed to read document.')
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin, document } = guard.ctx

    const ifMatch = parseIfMatch(req.headers.get('if-match'))
    if (ifMatch === 'invalid') {
      return jsonError(400, 'If-Match must contain the numeric ETag from GET.')
    }
    const { data: revisionRow, error: revisionError } = await admin
      .from('documents')
      .select('content_revision')
      .eq('id', id)
      .maybeSingle()
    if (revisionError) throw revisionError
    const currentRevision = Number(revisionRow?.content_revision)
    if (!Number.isSafeInteger(currentRevision)) {
      throw new Error('Document revision is unavailable.')
    }
    const expectedRevision = ifMatch ?? currentRevision

    const payload = await parseDocPayload(req)
    if (!payload.ok) return jsonError(payload.status, payload.error)

    // Snapshot the PRE-update state so the change is restorable from the
    // version history panel. Best-effort — a snapshot failure is logged
    // inside the helper and does not block the update.
    await snapshotDocumentVersion(admin, id, apiActor(guard.ctx))

    const replaced = await replaceDocumentContent(
      admin,
      id,
      payload.html,
      payload.title,
      { expectedRevision },
    )

    // Apply artifact metadata if provided via headers or JSON body
    const { artifactMeta } = payload
    const artifactFields: Record<string, unknown> = {}
    if (artifactMeta.shareToArtifacts) artifactFields.shared_to_articles = true
    if (artifactMeta.authorName) artifactFields.custom_author_name = artifactMeta.authorName
    if (artifactMeta.tags.length > 0) artifactFields.article_tags = artifactMeta.tags

    if (Object.keys(artifactFields).length > 0) {
      await admin.from('documents').update(artifactFields).eq('id', id)
    }

    // If the doc is published, revalidate the /site/<slug> edge cache
    // so the updated content appears immediately (not after 60s TTL).
    const { data: pubInfo } = await admin
      .from('documents')
      .select('published_slug, published_at')
      .eq('id', id)
      .maybeSingle()

    let siteUrl: string | undefined
    if (pubInfo?.published_slug && pubInfo?.published_at) {
      await revalidateDocumentPaths(`/site/${pubInfo.published_slug}`)
      const base = getShareBaseUrl()
      siteUrl = `${base}/site/${pubInfo.published_slug}`
    }

    const url = buildDocUrl(req, id, document.share_code, document.share_token)
    const body: Record<string, unknown> = {
      id,
      url,
      revision: replaced.revision,
      region_sync_engine: replaced.regionSyncEngine,
    }
    if (siteUrl) {
      body.siteUrl = siteUrl
      body.slug = pubInfo!.published_slug
    }
    return NextResponse.json(body, {
      status: 200,
      headers:
        replaced.revision !== null
          ? { ETag: etagForRevision(replaced.revision) }
          : undefined,
    })
  } catch (error) {
    console.error('[v1/docs/:id] update failed:', error)
    if (error instanceof DocumentRevisionConflictError) {
      return NextResponse.json(
        {
          error: error.message,
          code: 'revision_conflict',
          expected_revision: error.expectedRevision,
          current_revision: error.currentRevision ?? null,
        },
        {
          status: 412,
          headers:
            error.currentRevision !== undefined
              ? { ETag: etagForRevision(error.currentRevision) }
              : undefined,
        },
      )
    }
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return jsonError(500, message)
  }
}

// PATCH behaves identically — a full-content replace either way.
export const PATCH = PUT

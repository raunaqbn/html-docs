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
import {
  refreshStructuredProjection,
  restoreStructuredContent,
} from '@/lib/structured-documents'
import { markdownToStructuredContent } from '@html-docs/editor/structured/markdown'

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
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (!full) return jsonError(404, 'Document not found.')

    const revision = Number(full.content_revision)
    if (
      req.headers.get('accept')?.includes('text/markdown') &&
      full.source_format === 'markdown' &&
      typeof full.source_markdown === 'string'
    ) {
      return new NextResponse(full.source_markdown, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          ...(Number.isSafeInteger(revision)
            ? { ETag: etagForRevision(revision) }
            : {}),
        },
      })
    }

    const regions =
      document.editor_engine === 'structured'
        ? []
        : await fetchAllRegionsAdmin(admin, id)

    return NextResponse.json(
      {
        id,
        title: document.title,
        url: buildDocUrl(req, id, document.share_code, document.share_token, document.owner_id),
        editUrl: buildDocUrl(req, id, document.share_code, document.share_token, document.owner_id),
        visibility: document.visibility,
        editor_engine:
          document.editor_engine === 'structured' ? 'structured' : 'regions',
        share_can_edit: Boolean(document.share_can_edit),
        html_content: full.html_content,
        source_format:
          full.source_format === 'markdown' ? 'markdown' : 'html',
        markdown:
          full.source_format === 'markdown' ? full.source_markdown : null,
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

    if (
      document.editor_engine === 'structured' &&
      ifMatch !== null &&
      ifMatch !== currentRevision
    ) {
      throw new DocumentRevisionConflictError(ifMatch, currentRevision)
    }

    const payload = await parseDocPayload(req)
    if (!payload.ok) return jsonError(payload.status, payload.error)
    if (
      payload.artifactMeta.shareToArtifacts ||
      payload.artifactMeta.authorName ||
      payload.artifactMeta.tags.length > 0
    ) {
      return jsonError(
        400,
        'Publication metadata is not available through the API. Manage publication from the document settings.',
      )
    }
    if (
      document.editor_engine === 'structured' &&
      (payload.sourceFormat !== 'markdown' || !payload.sourceMarkdown)
    ) {
      return jsonError(
        400,
        'Structured Markdown documents must be replaced with a Markdown payload.',
      )
    }
    if (
      document.editor_engine !== 'structured' &&
      payload.sourceFormat === 'markdown'
    ) {
      return jsonError(
        409,
        'This HTML document cannot be converted to Markdown in place. Create a new Markdown document instead.',
      )
    }

    // Snapshot the PRE-update state so the change is restorable from the
    // version history panel. Best-effort — a snapshot failure is logged
    // inside the helper and does not block the update.
    await snapshotDocumentVersion(admin, id, apiActor(guard.ctx))

    let replaced: {
      revision: number | null
      regionSyncEngine: 'legacy' | 'yjs'
    }
    if (document.editor_engine === 'structured') {
      // Narrowed by the validation above.
      const sourceMarkdown = payload.sourceMarkdown!
      const currentProjection = await refreshStructuredProjection(id, {
        admin,
        requireCurrent: true,
      })
      if (!currentProjection) {
        throw new Error('Structured document projection is unavailable.')
      }
      await restoreStructuredContent({
        documentId: id,
        content: markdownToStructuredContent(sourceMarkdown),
        theme: currentProjection.theme,
        title: payload.title,
        sourceFormat: 'markdown',
        sourceMarkdown,
        expectedContent: currentProjection.content,
        admin,
      })
      const { data: nextRevisionRow } = await admin
        .from('documents')
        .select('content_revision')
        .eq('id', id)
        .maybeSingle()
      const nextRevision = Number(nextRevisionRow?.content_revision)
      replaced = {
        revision: Number.isSafeInteger(nextRevision) ? nextRevision : null,
        regionSyncEngine: 'legacy',
      }
    } else {
      replaced = await replaceDocumentContent(
        admin,
        id,
        payload.html,
        payload.title,
        { expectedRevision },
      )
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

    const url = buildDocUrl(req, id, document.share_code, document.share_token, document.owner_id)
    const body: Record<string, unknown> = {
      id,
      url,
      editUrl: url,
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

import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import {
  replaceDocumentContent,
  snapshotDocumentVersion,
  fetchAllRegionsAdmin,
} from '@/lib/document-api-ops'
import { guardDocRequest, jsonError } from '../../_helpers'
import { apiActor } from '../../_auth'
import { parseDocPayload, buildDocUrl } from '../_shared'
import { getShareBaseUrl } from '@/lib/share-url'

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
 * A `PUT` re-derives every region key, so comments anchored to the old
 * content are orphaned — prefer `PATCH /api/v1/docs/:id/regions/:key` for
 * targeted edits. The pre-update state is always snapshotted to version
 * history, so a `PUT` is restorable.
 */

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
      .select('html_content, updated_at')
      .eq('id', id)
      .maybeSingle()
    if (!full) return jsonError(404, 'Document not found.')

    const regions = await fetchAllRegionsAdmin(admin, id)

    return NextResponse.json({
      id,
      title: document.title,
      visibility: document.visibility,
      share_can_edit: Boolean(document.share_can_edit),
      html_content: full.html_content,
      regions,
      updated_at: full.updated_at,
    })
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

    const payload = await parseDocPayload(req)
    if (!payload.ok) return jsonError(payload.status, payload.error)

    // Snapshot the PRE-update state so the change is restorable from the
    // version history panel. Best-effort — a snapshot failure is logged
    // inside the helper and does not block the update.
    await snapshotDocumentVersion(admin, id, apiActor(guard.ctx))

    await replaceDocumentContent(admin, id, payload.html, payload.title)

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
      revalidatePath(`/site/${pubInfo.published_slug}`)
      const base = getShareBaseUrl(req)
      siteUrl = `${base}/site/${pubInfo.published_slug}`
    }

    const url = buildDocUrl(req, id, document.share_code, document.share_token)
    const body: Record<string, unknown> = { id, url }
    if (siteUrl) {
      body.siteUrl = siteUrl
      body.slug = pubInfo!.published_slug
    }
    return NextResponse.json(body, { status: 200 })
  } catch (error) {
    console.error('[v1/docs/:id] update failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to update document.'
    return jsonError(500, message)
  }
}

// PATCH behaves identically — a full-content replace either way.
export const PATCH = PUT

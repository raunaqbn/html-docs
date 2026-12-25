/**
 * Document operations for the agent-facing API (`/api/v1/docs`).
 *
 * This is a PLAIN module — deliberately NOT a `'use server'` file. Everything
 * here runs with the Supabase admin client and performs NO per-user auth
 * check; the API routes that import it do their own token-gating first.
 * Exporting these from `lib/actions/documents.ts` (a `'use server'` module)
 * would turn them into unauthenticated RPC endpoints reachable from the
 * browser — a security hole. Keeping them in a non-action module means they
 * can only ever be called from server code (the API route handlers).
 */

import { reviewEvent } from '@/lib/review-events'
import { fetchAllRegions as fetchAllRegionsAdmin, insertRegionsBatched } from '@/lib/region-rows'
import { randomUUID } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import { parseHtml, RegionPayloadError } from '@/lib/html-parser'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import { isSpaCandidate, snapshotSpaHtml } from '@/lib/spa-snapshot'
import { preRenderMermaidForHtml } from '@/lib/mermaid-prerender'
import { bustDocumentCache } from '@/lib/document-cache'
import { insertRowWithFallback } from '@/lib/db-insert-fallback'
import { generateShareCode } from '@/lib/share-url'
import {
  createInitialStructuredProjection,
  refreshStructuredProjection,
} from '@/lib/structured-documents'
import {
  markdownToStructuredContent,
  structuredContentToMarkdown,
} from '@html-docs/editor/structured/markdown'
import {
  hashSourceHtml,
  initializeRegionYjsDocument,
  persistRegionContentThroughYjs,
} from '@/lib/region-yjs'

type AdminClient = ReturnType<typeof createAdminClient>


/**
 * Remove `<mark class="comment-highlight">…</mark>` wrappers, keeping inner
 * content. Comment highlights are a UI-only annotation; they must never be
 * persisted. Mirrors `stripCommentHighlights` in lib/actions/documents.ts —
 * duplicated here so this plain module stays free of 'use server' imports.
 */
function stripCommentHighlights(html: string): string {
  return html.replace(
    /<mark\b[^>]*\bclass\s*=\s*["'][^"']*\bcomment-highlight\b[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi,
    '$1',
  )
}

export { fetchAllRegionsAdmin }

/** Identity attributed to an API-captured snapshot. A `type` of 'user'
 *  (device session) records the version as the account's own —
 *  author_type 'human', created_by set — instead of as an agent. */
export interface SnapshotAuthor {
  name: string
  userId?: string | null
  type?: 'agent' | 'user'
}

/**
 * Capture the document's CURRENT state as a new `document_versions` row.
 *
 * Call this BEFORE replacing content so an API-driven update is restorable
 * from the version history panel, exactly like a manual edit. The snapshot
 * is auto-style: `name` is null (the UI shows a timestamp label).
 */
export async function snapshotDocumentVersion(
  admin: AdminClient,
  documentId: string,
  author?: SnapshotAuthor,
): Promise<number | null> {
  let result = await admin.from('documents')
    .select('title, editor_engine, html_content, source_format, source_markdown')
    .eq('id', documentId).single()
  if (result.error?.code === '42703' || result.error?.code === 'PGRST204') {
    result = await admin.from('documents').select('*').eq('id', documentId).single()
  }
  const { data: document, error: docError } = result

  if (docError || !document) {
    console.error('[document-api-ops] snapshot document read error:', docError)
    return null
  }

  let snapshot: Record<string, unknown>
  if (document.editor_engine === 'structured') {
    try {
      const projection = await refreshStructuredProjection(documentId, {
        admin,
        requireCurrent: true,
      })
      if (!projection) return null
      snapshot = {
        editor_engine: 'structured',
        title: document.title,
        html_content: projection.compiled_html,
        regions: [],
        schema_version: projection.schema_version,
        content: projection.content,
        theme: projection.theme,
        source_format:
          document.source_format === 'markdown' ? 'markdown' : 'html',
        source_markdown:
          document.source_format === 'markdown'
            ? structuredContentToMarkdown(
                projection.content,
                document.source_markdown,
              )
            : null,
        markdown_dialect:
          document.source_format === 'markdown' ? 'gfm' : null,
      }
    } catch (error) {
      console.error('[document-api-ops] structured snapshot error:', error)
      return null
    }
  } else {
    let regions: Array<{ region_key: string; content: string }> = []
    try {
      regions = await fetchAllRegionsAdmin(admin, documentId)
    } catch (error) {
      console.error('[document-api-ops] snapshot regions read error:', error)
      return null
    }
    snapshot = {
      editor_engine: 'regions',
      title: document.title,
      html_content: document.html_content,
      regions: regions.map((region) => ({
        region_key: region.region_key,
        content: region.content,
      })),
    }
  }

  const { data: versionData, error: versionError } = await admin
    .from('document_versions')
    .select('version_number')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)

  if (versionError) {
    console.error('[document-api-ops] snapshot version lookup error:', versionError)
    return null
  }

  const nextVersion = (versionData?.[0]?.version_number || 0) + 1
  // name / author_type / agent_name are added by later migrations; drop
  // any the deployed schema is missing rather than failing the snapshot.
  const { error: insertError, droppedColumns } = await insertRowWithFallback(
    admin,
    'document_versions',
    {
      document_id: documentId,
      version_number: nextVersion,
      snapshot,
      editor_engine:
        document.editor_engine === 'structured' ? 'structured' : 'regions',
      name: null,
      created_by: author?.type === 'user' ? (author.userId ?? null) : null,
      author_type: author && author.type !== 'user' ? 'agent' : 'human',
      agent_name: author && author.type !== 'user' ? author.name : null,
    },
    ['name', 'author_type', 'agent_name', 'editor_engine'],
    'id',
  )
  if (droppedColumns.length > 0) {
    console.warn(
      `[document-api-ops] document_versions is missing column(s): ${droppedColumns.join(', ')} — ` +
        'snapshot saved without them. Run the pending scripts/sql migration.',
    )
  }

  if (insertError) {
    console.error('[document-api-ops] snapshot insert error:', insertError)
    return null
  }

  return nextVersion
}

/**
 * Replace a document's entire content with freshly-parsed HTML.
 *
 * Reruns the Tailwind precompile + region parser on `rawHtml`, overwrites the
 * shell, then deletes and re-inserts every `editable_regions` row.
 *
 * Existing `data-editable-region` and `data-hd-block-id` values are retained,
 * so agent round-trips can preserve comment anchors. Callers should use the
 * conditional revision contract to avoid overwriting a human review edit.
 */
export class DocumentRevisionConflictError extends Error {
  constructor(
    public readonly expectedRevision: number,
    public readonly currentRevision?: number,
  ) {
    super('Document changed since it was read. Fetch the latest revision and retry.')
    this.name = 'DocumentRevisionConflictError'
  }
}

export interface ReplaceDocumentContentOptions {
  expectedRevision?: number
  snapshotAuthor?: SnapshotAuthor
  redetect?: { sourceHtml: string | null; artifact: string | null }
}

export interface ReplaceDocumentContentResult {
  regionCount: number
  revision: number | null
  regionSyncEngine: 'legacy' | 'yjs'
}

async function prepareApiHtml(rawHtml: string, redetect = false) {
  // Redetection is local. Never send existing private diagrams to Kroki.
  const mermaidRendered = redetect ? rawHtml : await preRenderMermaidForHtml(rawHtml)
  const preparedHtml = await precompileTailwindForHtml(mermaidRendered)
  const options = { recollectExistingRegions: true, rejectRegionPlaceholders: true }
  const parsed = parseHtml(preparedHtml, { ...options, allowInlineScripts: true })
  if (Object.values(parsed.regions).some(value => /^\{\{region-[a-z0-9_-]+\}\}$/i.test(value.trim()))) {
    throw new RegionPayloadError('Send populated HTML instead of region placeholders.')
  }
  if (isSpaCandidate(parsed.shellHtml, parsed.regions)) {
    const snapshot = await snapshotSpaHtml(preparedHtml)
    if (snapshot) {
      const rendered = parseHtml(snapshot, options)
      // Don't trade a working interactive document for an empty snapshot.
      if (Object.values(rendered.regions).some(value => value.trim())) {
        return { ...rendered, sourceHtml: preparedHtml }
      }
    }
  }
  return { ...parsed, sourceHtml: null }
}

export async function replaceDocumentContent(
  admin: AdminClient,
  documentId: string,
  rawHtml: string,
  title?: string,
  options: ReplaceDocumentContentOptions = {},
): Promise<ReplaceDocumentContentResult> {
  // Capture the revision BEFORE expensive preparation or snapshot reads.
  // Never fall back to separate shell update / delete / insert requests.
  let expectedRevision = options.expectedRevision
  if (expectedRevision === undefined) {
    const { data, error } = await admin.from('documents')
      .select('content_revision').eq('id', documentId).maybeSingle()
    if (error) throw error
    expectedRevision = Number(data?.content_revision)
  }
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new Error('Atomic document replacement requires a valid content revision.')
  }

  const parsed = await prepareApiHtml(rawHtml, !!options.redetect)
  const { shellHtml, regions } = parsed
  const sourceHtml = options.redetect?.sourceHtml ?? parsed.sourceHtml
  const artifact = options.redetect?.artifact ?? rawHtml
  if (!Object.values(regions).some(value => value.trim())) {
    const { data, error } = await admin.from('editable_regions')
      .select('region_key').eq('document_id', documentId).limit(1)
    if (error) throw error
    if (data?.length) {
      throw new RegionPayloadError('Replacement would empty all editable regions. Send populated HTML or create a fresh document.')
    }
  }
  if (options.snapshotAuthor && !await snapshotDocumentVersion(admin, documentId, options.snapshotAuthor)) {
    throw new Error('Could not save a version before replacement.')
  }

  const { data: replacedRevision, error } = await admin.rpc('replace_region_document', {
    p_document_id: documentId,
    p_expected_revision: expectedRevision,
    p_new_html: shellHtml,
    p_regions: regions,
    p_title: title?.trim() || null,
    p_source_artifact_html: artifact,
    p_source_html_sha256: hashSourceHtml(artifact),
    p_spa_source_html: sourceHtml,
  })
  if (error) throw error
  if (replacedRevision === null) {
    const { data: latest } = await admin.from('documents')
      .select('content_revision').eq('id', documentId).maybeSingle()
    throw new DocumentRevisionConflictError(expectedRevision, Number(latest?.content_revision) || undefined)
  }
  const revision = Number(replacedRevision)
  let regionSyncEngine: 'legacy' | 'yjs' = 'legacy'
  if (!sourceHtml) {
    try {
      const generation = await initializeRegionYjsDocument({
        admin,
        documentId,
        regions,
        committedRevision: revision,
      })
      if (generation) regionSyncEngine = 'yjs'
    } catch (error) {
      console.error(
        '[region-yjs] replacement initialization failed; keeping legacy sync:',
        error,
      )
    }
  }

  await bustDocumentCache(documentId)
  reviewEvent('document_revised')
  return { revision, regionSyncEngine, regionCount: Object.keys(regions).length }
}

export type UpdateRegionResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'changed_content' }

/**
 * Replace the content of a SINGLE editable region, addressed by its
 * `region_key`. This leaves the shell HTML and every other region — and their
 * anchored comments — untouched. It is the precise, anchor-preserving edit
 * path for API callers.
 *
 * Returns `{ ok: false, reason: 'not_found' }` if no region with that key
 * exists on the doc — the caller should surface a 404 rather than letting
 * a stray `editable_regions` row (a key absent from the shell) be created.
 */
export async function updateRegionContentAdmin(
  admin: AdminClient,
  documentId: string,
  regionKey: string,
  content: string,
  options: { expectedContent?: string } = {},
): Promise<UpdateRegionResult> {
  const { data: existing, error: lookupError } = await admin
    .from('editable_regions')
    .select('id, content')
    .eq('document_id', documentId)
    .eq('region_key', regionKey)
    .maybeSingle()

  if (lookupError) throw lookupError
  if (!existing) return { ok: false, reason: 'not_found' }
  if (
    options.expectedContent !== undefined &&
    existing.content !== options.expectedContent
  ) {
    return { ok: false, reason: 'changed_content' }
  }

  const cleanContent = stripCommentHighlights(content)
  const yjsPersistence = await persistRegionContentThroughYjs({
    admin,
    documentId,
    regionKey,
    content: cleanContent,
    expectedContent: options.expectedContent,
  })
  if (yjsPersistence === 'conflict') {
    return { ok: false, reason: 'changed_content' }
  }
  if (yjsPersistence === 'legacy') {
    let updateQuery = admin
      .from('editable_regions')
      .update({
        content: cleanContent,
        updated_at: new Date().toISOString(),
      })
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
    if (options.expectedContent !== undefined) {
      updateQuery = updateQuery.eq('content', options.expectedContent)
    }
    const { data: updatedRows, error: updateError } =
      await updateQuery.select('id')
    if (updateError) throw updateError
    if (!updatedRows?.length) {
      return { ok: false, reason: 'changed_content' }
    }
  }

  await admin
    .from('documents')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', documentId)

  await bustDocumentCache(documentId)
  reviewEvent('document_revised')
  return { ok: true }
}

// ── Agent-facing document creation ────────────────────────────────────

export interface CreateDocumentFromApiResult {
  id: string
  title: string
  shareToken: string
  shareCode: string
  ownerId: string | null
  visibility: string
  contentRevision: number | null
  regionSyncEngine: 'legacy' | 'yjs'
}

export interface CreateDocumentFromApiOptions {
  sourceFormat?: 'html' | 'markdown'
  sourceMarkdown?: string | null
}

/**
 * Create a new document from the agent-facing API.
 *
 * Unlike `importDocument` (a 'use server' action that depends on browser
 * session cookies), this uses the admin client directly, accepts an explicit
 * `userId` for ownership, and ALWAYS preserves inline scripts.
 *
 * This is the right path for agent-created content: agents building
 * dashboards, interactive sites, and JS-driven apps need their scripts to
 * survive the import pipeline. The block editor disables script tags, but
 * Shadow DOM itself does not isolate untrusted scripts.
 *
 * When `userId` is provided, the doc is created as private + owned (the
 * agent authenticated with an API key). When null, the doc is anonymous +
 * unlisted (same as the legacy path).
 */
export async function createDocumentFromApi(
  admin: AdminClient,
  rawHtml: string,
  title: string,
  userId: string | null,
  options: CreateDocumentFromApiOptions = {},
): Promise<CreateDocumentFromApiResult> {
  if (options.sourceFormat === 'markdown') {
    const sourceMarkdown = options.sourceMarkdown ?? rawHtml
    const content = markdownToStructuredContent(sourceMarkdown)
    const shareToken = randomUUID().slice(0, 8)
    const shareCode = generateShareCode()
    const {
      data: document,
      error: docError,
      droppedColumns,
    } = await insertRowWithFallback<{
      id: string
      owner_id: string | null
      title: string
      visibility: string
      share_token: string
      share_code: string
    }>(
      admin,
      'documents',
      {
        owner_id: userId,
        title: title || 'Untitled Document',
        html_content: '',
        visibility: userId ? 'private' : 'unlisted',
        is_blank: false,
        editor_engine: 'structured',
        source: 'api',
        source_format: 'markdown',
        source_markdown: sourceMarkdown,
        markdown_dialect: 'gfm',
        share_token: shareToken,
        share_code: shareCode,
      },
      ['source', 'source_format', 'source_markdown', 'markdown_dialect'],
      'id, owner_id, title, visibility, share_token, share_code',
    )

    if (docError || !document) {
      console.error('[document-api-ops] Markdown document insert error:', docError)
      throw docError ?? new Error('Failed to create Markdown document.')
    }
    if (
      droppedColumns.includes('source_format') ||
      droppedColumns.includes('source_markdown')
    ) {
      await admin.from('documents').delete().eq('id', document.id)
      throw new Error(
        'Markdown storage is not available yet. Apply scripts/sql/documents_markdown.sql and retry.',
      )
    }

    try {
      await createInitialStructuredProjection({
        documentId: document.id,
        title: document.title,
        content,
        admin,
      })
    } catch (error) {
      await admin.from('documents').delete().eq('id', document.id)
      throw error
    }

    const { data: revisionRow } = await admin
      .from('documents')
      .select('content_revision')
      .eq('id', document.id)
      .maybeSingle()
    const revisionValue = Number(revisionRow?.content_revision)

    return {
      id: document.id,
      title: document.title,
      shareToken: document.share_token,
      shareCode: document.share_code,
      ownerId: document.owner_id,
      visibility: document.visibility,
      contentRevision: Number.isSafeInteger(revisionValue) ? revisionValue : null,
      regionSyncEngine: 'legacy',
    }
  }

  const { shellHtml, regions, sourceHtml } = await prepareApiHtml(rawHtml)

  // Mint share metadata up front so we don't need a second round trip.
  const shareToken = randomUUID().slice(0, 8)
  const shareCode = generateShareCode()

  const {
    data: document,
    error: docError,
    droppedColumns,
  } = await insertRowWithFallback<{
    id: string
    owner_id: string | null
    title: string
    visibility: string
    share_token: string
    share_code: string
  }>(
    admin,
    'documents',
    {
      owner_id: userId,
      title: title || 'Untitled Document',
      html_content: shellHtml,
      visibility: userId ? 'private' : 'unlisted',
      is_blank: false,
      source: 'api',
      share_token: shareToken,
      share_code: shareCode,
      source_html: sourceHtml,
      source_artifact_html: rawHtml,
      source_html_sha256: hashSourceHtml(rawHtml),
    },
    ['source_html', 'source_artifact_html', 'source_html_sha256'],
    'id, owner_id, title, visibility, share_token, share_code',
  )

  if (docError || !document) {
    console.error('[document-api-ops] createDocumentFromApi insert error:', docError)
    throw docError ?? new Error('Failed to create document.')
  }
  if (droppedColumns.length > 0) {
    console.warn(
      `[document-api-ops] documents is missing column(s): ${droppedColumns.join(', ')} — ` +
        'agent document creation remains on the legacy preservation path until migrations are applied.',
    )
  }

  // Insert editable regions
  const regionInserts = Object.entries(regions).map(([regionKey, content]) => ({
    document_id: document.id,
    region_key: regionKey,
    content,
  }))
  if (regionInserts.length > 0) {
    try {
      await insertRegionsBatched(admin, regionInserts)
    } catch (error) {
      await admin.from('documents').delete().eq('id', document.id)
      throw error
    }
  }

  let regionSyncEngine: 'legacy' | 'yjs' = 'legacy'
  if (!sourceHtml) {
    try {
      const generation = await initializeRegionYjsDocument({
        admin,
        documentId: document.id,
        regions,
      })
      if (generation) regionSyncEngine = 'yjs'
    } catch (error) {
      console.error(
        '[region-yjs] agent document initialization failed; keeping legacy sync:',
        error,
      )
    }
  }

  const { data: revisionRow } = await admin
    .from('documents')
    .select('content_revision')
    .eq('id', document.id)
    .maybeSingle()
  const revisionValue = Number(revisionRow?.content_revision)
  const contentRevision = Number.isSafeInteger(revisionValue)
    ? revisionValue
    : null

  console.log(
    `[document-api-ops] createDocumentFromApi → doc ${document.id}, ` +
      `${regionInserts.length} regions, html ${shellHtml.length} bytes, ` +
      `owner=${userId ?? 'anonymous'}`,
  )

  return {
    id: document.id,
    title: document.title,
    shareToken: document.share_token,
    shareCode: document.share_code,
    ownerId: document.owner_id,
    visibility: document.visibility,
    contentRevision,
    regionSyncEngine,
  }
}

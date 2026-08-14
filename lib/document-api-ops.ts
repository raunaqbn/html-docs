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

import { randomUUID } from 'crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import { parseHtml } from '@/lib/html-parser'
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

const REGIONS_PAGE_SIZE = 1000
const REGIONS_INSERT_BATCH = 500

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

/** Page through `editable_regions` (Supabase caps a single query at 1000 rows). */
export async function fetchAllRegionsAdmin(
  admin: AdminClient,
  documentId: string,
): Promise<Array<{ region_key: string; content: string }>> {
  const all: Array<{ region_key: string; content: string }> = []
  let from = 0
  while (true) {
    const { data, error } = await admin
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as Array<{ region_key: string; content: string }>))
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }
  return all
}

/** Insert region rows in chunks to stay under the ~1 MB request body limit. */
async function insertRegionsBatched(
  admin: AdminClient,
  rows: Array<{ document_id: string; region_key: string; content: string }>,
) {
  for (let i = 0; i < rows.length; i += REGIONS_INSERT_BATCH) {
    const chunk = rows.slice(i, i + REGIONS_INSERT_BATCH)
    const { error } = await admin.from('editable_regions').insert(chunk)
    if (error) throw error
  }
}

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
  const { data: document, error: docError } = await admin
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .single()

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
}

export interface ReplaceDocumentContentResult {
  revision: number | null
  regionSyncEngine: 'legacy' | 'yjs'
}

function isMissingDatabaseCapability(
  error: { code?: string; message?: string } | null,
  capability: string,
): boolean {
  if (!error) return false
  return (
    error.code === 'PGRST202' ||
    error.code === 'PGRST204' ||
    new RegExp(capability, 'i').test(error.message || '') &&
      /schema cache|could not find|does not exist|column/i.test(
        error.message || '',
      )
  )
}

export async function replaceDocumentContent(
  admin: AdminClient,
  documentId: string,
  rawHtml: string,
  title?: string,
  options: ReplaceDocumentContentOptions = {},
): Promise<ReplaceDocumentContentResult> {
  const mermaidRendered = await preRenderMermaidForHtml(rawHtml)
  const preparedHtml = await precompileTailwindForHtml(mermaidRendered)
  // Trust existing content's inline scripts — the doc already lives in our DB
  // and the API caller is token-authorized (same posture as redetectRegions).
  let { shellHtml, regions } = parseHtml(preparedHtml, {
    allowInlineScripts: true,
    recollectExistingRegions: true,
  })

  // If the replacement HTML is a script-generated SPA, snapshot it so the new
  // content is editable and preserve the original in source_html. If it's
  // static, clear source_html so it always reflects the CURRENT source (a doc
  // that stops being an SPA shouldn't keep a stale snapshot source around).
  let sourceHtml: string | null = null
  if (isSpaCandidate(shellHtml, regions)) {
    const snapshot = await snapshotSpaHtml(preparedHtml)
    if (snapshot) {
      sourceHtml = preparedHtml
      const reParsed = parseHtml(snapshot, {
        allowInlineScripts: false,
        recollectExistingRegions: true,
      })
      shellHtml = reParsed.shellHtml
      regions = reParsed.regions
    }
  }

  const { data: current, error: currentError } = await admin
    .from('documents')
    .select('content_revision')
    .eq('id', documentId)
    .maybeSingle()

  const revisionUnavailable = isMissingDatabaseCapability(
    currentError,
    'content_revision',
  )
  if (currentError && !revisionUnavailable) throw currentError
  if (!revisionUnavailable && !current) {
    throw new Error('Document not found.')
  }

  const currentRevision = Number(current?.content_revision)
  const expectedRevision =
    options.expectedRevision ??
    (Number.isSafeInteger(currentRevision) ? currentRevision : undefined)

  if (options.expectedRevision !== undefined && revisionUnavailable) {
    throw new Error(
      'Conditional document replacement requires the region Yjs collaboration migration.',
    )
  }

  let usedAtomicReplace = false
  let revision: number | null = null
  if (expectedRevision !== undefined) {
    const { data: replacedRevision, error: replaceError } = await admin.rpc(
      'replace_region_document',
      {
        p_document_id: documentId,
        p_expected_revision: expectedRevision,
        p_new_html: shellHtml,
        p_regions: regions,
        p_title: typeof title === 'string' ? title.trim() || null : null,
        p_source_artifact_html: rawHtml,
        p_source_html_sha256: hashSourceHtml(rawHtml),
        p_spa_source_html: sourceHtml,
      },
    )
    if (!replaceError) {
      if (replacedRevision === null) {
        const { data: latest } = await admin
          .from('documents')
          .select('content_revision')
          .eq('id', documentId)
          .maybeSingle()
        throw new DocumentRevisionConflictError(
          expectedRevision,
          Number(latest?.content_revision) || undefined,
        )
      }
      usedAtomicReplace = true
      revision = Number(replacedRevision)
    } else if (
      !isMissingDatabaseCapability(replaceError, 'replace_region_document')
    ) {
      throw replaceError
    } else if (options.expectedRevision !== undefined) {
      throw new Error(
        'Conditional document replacement is unavailable until the region Yjs collaboration migration is applied.',
      )
    }
  }

  // Rollout fallback for environments where the additive migration has not
  // landed yet. Existing editing remains available, but conditional writes
  // above fail closed rather than pretending to be concurrency-safe.
  if (!usedAtomicReplace) {
    const update: Record<string, unknown> = {
      html_content: shellHtml,
      updated_at: new Date().toISOString(),
      source_html: sourceHtml,
      source_artifact_html: rawHtml,
      source_html_sha256: hashSourceHtml(rawHtml),
      region_sync_engine: 'legacy',
    }
    if (typeof title === 'string' && title.trim()) update.title = title.trim()

    const optionalColumns = [
      'source_artifact_html',
      'source_html_sha256',
      'region_sync_engine',
      'source_html',
    ]
    for (let attempt = 0; ; attempt += 1) {
      const { error } = await admin
        .from('documents')
        .update(update)
        .eq('id', documentId)
      if (!error) break
      const message = error.message || ''
      const missing = optionalColumns.find(
        (column) =>
          column in update &&
          new RegExp(`\\b${column}\\b`, 'i').test(message),
      )
      if (!missing || attempt >= optionalColumns.length) throw error
      delete update[missing]
    }

    const { error: deleteError } = await admin
      .from('editable_regions')
      .delete()
      .eq('document_id', documentId)
    if (deleteError) throw deleteError

    const regionInserts = Object.entries(regions).map(
      ([regionKey, content]) => ({
        document_id: documentId,
        region_key: regionKey,
        content,
      }),
    )
    if (regionInserts.length > 0) {
      await insertRegionsBatched(admin, regionInserts)
    }
  }

  let regionSyncEngine: 'legacy' | 'yjs' = 'legacy'
  if (!sourceHtml) {
    try {
      const generation = await initializeRegionYjsDocument({
        admin,
        documentId,
        regions,
      })
      if (generation) regionSyncEngine = 'yjs'
    } catch (error) {
      console.error(
        '[region-yjs] replacement initialization failed; keeping legacy sync:',
        error,
      )
    }
  }

  if (!revisionUnavailable) {
    const { data: latest } = await admin
      .from('documents')
      .select('content_revision')
      .eq('id', documentId)
      .maybeSingle()
    const value = Number(latest?.content_revision)
    revision = Number.isSafeInteger(value) ? value : null
  }
  await bustDocumentCache(documentId)
  return { revision, regionSyncEngine }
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
 * survive the import pipeline. The shadow DOM isolation in the editor is the
 * security boundary — not script stripping.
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

  // Pre-render Mermaid diagrams to inline SVGs.
  const mermaidRendered = await preRenderMermaidForHtml(rawHtml)
  // Precompile Tailwind CDN → inline styles so shadow DOM renders correctly.
  const preparedHtml = await precompileTailwindForHtml(mermaidRendered)

  // ALWAYS allow inline scripts for API-created content. Agents intentionally
  // include JS for dashboards, interactive sites, charts, etc. The legacy path
  // stripped scripts because importDocument() defaults to no source — that was
  // a bug for the API use case.
  let { shellHtml, regions } = parseHtml(preparedHtml, {
    allowInlineScripts: true,
    recollectExistingRegions: true,
  })

  // The API is the highest-volume source of script-generated docs (agents
  // building dashboards / interactive sites). When one renders to ~zero
  // regions, snapshot it in headless Chromium and re-parse the rendered DOM so
  // edit and comment work. The original is preserved in source_html.
  let sourceHtml: string | null = null
  if (isSpaCandidate(shellHtml, regions)) {
    const snapshot = await snapshotSpaHtml(preparedHtml)
    if (snapshot) {
      sourceHtml = preparedHtml
      const reParsed = parseHtml(snapshot, {
        allowInlineScripts: false,
        recollectExistingRegions: true,
      })
      shellHtml = reParsed.shellHtml
      regions = reParsed.regions
    }
  }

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

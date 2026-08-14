import 'server-only'

import { createHash } from 'node:crypto'
import * as Y from 'yjs'
import {
  prosemirrorJSONToYDoc,
  prosemirrorToYXmlFragment,
  yDocToProsemirrorJSON,
} from 'y-prosemirror'
import {
  compileStructuredDocument,
  structuredDocumentToPlainText,
} from '@html-docs/editor/structured/serializer'
import {
  createInitialStructuredContent,
  DEFAULT_STRUCTURED_THEME,
  normalizeStructuredTheme,
  STRUCTURED_SCHEMA_VERSION,
  type StructuredDocumentProjection,
  type StructuredDocumentTheme,
} from '@html-docs/editor/structured/types'
import {
  structuredSchema,
  validateStructuredContent,
} from '@html-docs/editor/structured/schema'
import { structuredContentToMarkdown } from '@html-docs/editor/structured/markdown'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordStructuredEditorEvent } from '@/lib/structured-events'

type AdminClient = ReturnType<typeof createAdminClient>

const STRUCTURED_YJS_FRAGMENT = 'default'
const STRUCTURED_UPDATE_PAGE_SIZE = 1_000
const MAX_STRUCTURED_UPDATE_BYTES = 1_000_000

export function structuredRoomId(documentId: string): string {
  return `structured:${documentId}`
}

function encodeYjsUpdate(update: Uint8Array): string {
  return Buffer.from(update).toString('base64')
}

function decodeYjsUpdate(update: string): Uint8Array {
  return new Uint8Array(Buffer.from(update, 'base64'))
}

function yDocFromContent(
  content: StructuredDocumentProjection['content'],
): Y.Doc {
  return prosemirrorJSONToYDoc(
    structuredSchema,
    validateStructuredContent(content),
    STRUCTURED_YJS_FRAGMENT,
  )
}

async function fetchStructuredUpdates(
  admin: AdminClient,
  documentId: string,
): Promise<Array<{ id: number; update_base64: string; created_at: string }>> {
  const rows: Array<{
    id: number
    update_base64: string
    created_at: string
  }> = []
  let from = 0

  while (true) {
    const { data, error } = await admin
      .from('structured_document_updates')
      .select('id, update_base64, created_at')
      .eq('document_id', documentId)
      .order('id', { ascending: true })
      .range(from, from + STRUCTURED_UPDATE_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data || []) as typeof rows
    rows.push(...page)
    if (page.length < STRUCTURED_UPDATE_PAGE_SIZE) break
    from += STRUCTURED_UPDATE_PAGE_SIZE
  }

  return rows
}

async function loadStructuredYDoc(
  documentId: string,
  admin: AdminClient,
): Promise<{
  ydoc: Y.Doc
  projection: StructuredDocumentProjection
  latestUpdateAt: string | null
}> {
  const projection = await getStructuredProjection(documentId, admin)
  if (!projection) {
    throw new StructuredProjectionUnavailableError(
      'Structured document projection not found.',
    )
  }

  let ydoc: Y.Doc
  if (projection.yjs_state) {
    ydoc = new Y.Doc()
    Y.applyUpdate(ydoc, decodeYjsUpdate(projection.yjs_state), 'supabase-snapshot')
  } else {
    ydoc = yDocFromContent(projection.content)
  }

  const updates = await fetchStructuredUpdates(admin, documentId)
  for (const row of updates) {
    Y.applyUpdate(ydoc, decodeYjsUpdate(row.update_base64), 'supabase-update-log')
  }

  return {
    ydoc,
    projection,
    latestUpdateAt:
      updates.length > 0 ? updates[updates.length - 1].created_at : null,
  }
}

function enabled(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes((value || '').trim().toLowerCase())
}

/**
 * Creation is independently gated from rendering. Turning this flag off only
 * stops new structured documents; documents already created still open through
 * the structured renderer.
 */
export function canCreateStructuredBlankDocument(userId: string): boolean {
  const allowlist = (process.env.STRUCTURED_BLANK_DOCS_USER_IDS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)

  if (allowlist.includes(userId)) return true
  if (allowlist.length > 0) return false
  return enabled(process.env.STRUCTURED_BLANK_DOCS_CREATION_ENABLED)
}

export function isStructuredEditingEnabled(): boolean {
  const value = process.env.STRUCTURED_EDITOR_ENABLED
  return value === undefined ? true : enabled(value)
}

function normalizeProjection(row: Record<string, unknown>): StructuredDocumentProjection {
  const content = validateStructuredContent(
    row.content as StructuredDocumentProjection['content'],
  )
  return {
    document_id: String(row.document_id),
    schema_version: Number(row.schema_version) || STRUCTURED_SCHEMA_VERSION,
    content,
    theme: normalizeStructuredTheme(
      (row.theme || {}) as Partial<StructuredDocumentTheme>,
    ),
    compiled_html: String(row.compiled_html || ''),
    plain_text: String(row.plain_text || ''),
    room_id: String(row.room_id),
    yjs_state:
      typeof row.yjs_state === 'string' && row.yjs_state
        ? row.yjs_state
        : null,
    yjs_updated_at:
      typeof row.yjs_updated_at === 'string' ? row.yjs_updated_at : null,
    liveblocks_updated_at:
      typeof row.liveblocks_updated_at === 'string'
        ? row.liveblocks_updated_at
        : null,
    projected_at: String(row.projected_at || new Date(0).toISOString()),
    created_at:
      typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at:
      typeof row.updated_at === 'string' ? row.updated_at : undefined,
  }
}

export async function getStructuredProjection(
  documentId: string,
  admin: AdminClient = createAdminClient(),
): Promise<StructuredDocumentProjection | null> {
  const { data, error } = await admin
    .from('structured_document_projections')
    .select('*')
    .eq('document_id', documentId)
    .maybeSingle()

  if (error) {
    console.error('[structured] projection read failed:', error)
    return null
  }
  if (!data) return null

  try {
    return normalizeProjection(data as Record<string, unknown>)
  } catch (error) {
    console.error('[structured] invalid stored projection:', error)
    return null
  }
}

export async function createInitialStructuredProjection(options: {
  documentId: string
  title: string
  admin?: AdminClient
  theme?: Partial<StructuredDocumentTheme>
  content?: StructuredDocumentProjection['content']
}): Promise<StructuredDocumentProjection> {
  const admin = options.admin || createAdminClient()
  const content = validateStructuredContent(
    options.content || createInitialStructuredContent(),
  )
  const theme = normalizeStructuredTheme(options.theme)
  const now = new Date().toISOString()
  const ydoc = yDocFromContent(content)
  const yjsState = encodeYjsUpdate(Y.encodeStateAsUpdate(ydoc))
  ydoc.destroy()
  const projection: StructuredDocumentProjection = {
    document_id: options.documentId,
    schema_version: STRUCTURED_SCHEMA_VERSION,
    content,
    theme,
    compiled_html: compileStructuredDocument(content, theme, options.title),
    plain_text: structuredDocumentToPlainText(content),
    room_id: structuredRoomId(options.documentId),
    yjs_state: yjsState,
    yjs_updated_at: now,
    liveblocks_updated_at: null,
    projected_at: now,
    created_at: now,
    updated_at: now,
  }

  const { error } = await admin.from('structured_document_projections').upsert(
    {
      document_id: projection.document_id,
      schema_version: projection.schema_version,
      content: projection.content,
      theme: projection.theme,
      compiled_html: projection.compiled_html,
      plain_text: projection.plain_text,
      room_id: projection.room_id,
      yjs_state: projection.yjs_state,
      yjs_updated_at: projection.yjs_updated_at,
      liveblocks_updated_at: projection.liveblocks_updated_at,
      projected_at: projection.projected_at,
      updated_at: now,
    },
    { onConflict: 'document_id' },
  )
  if (error) throw error

  const { error: documentError } = await admin
    .from('documents')
    .update({ html_content: projection.compiled_html })
    .eq('id', options.documentId)
  if (documentError) throw documentError

  return projection
}

export class StructuredProjectionUnavailableError extends Error {
  constructor(message = 'The live structured document is temporarily unavailable.') {
    super(message)
    this.name = 'StructuredProjectionUnavailableError'
  }
}

export class StructuredContentConflictError extends Error {
  constructor() {
    super('The structured document changed before the command batch was saved.')
    this.name = 'StructuredContentConflictError'
  }
}

/**
 * Rebuild the authoritative Yjs document from the durable Supabase snapshot
 * plus its append-only update log, then refresh the searchable/publishable
 * projection. Explicit publish/export/version/AI-context reads call this with
 * requireCurrent=true so they never depend on a delayed realtime message.
 */
export async function refreshStructuredProjection(
  documentId: string,
  options: {
    admin?: AdminClient
    requireCurrent?: boolean
    yjsUpdatedAt?: string
  } = {},
): Promise<StructuredDocumentProjection | null> {
  const admin = options.admin || createAdminClient()
  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('id, title, editor_engine')
    .eq('id', documentId)
    .maybeSingle()

  if (documentError || !document || document.editor_engine !== 'structured') {
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(
        documentError?.message || 'Structured document not found.',
      )
    }
    return null
  }

  let loaded: Awaited<ReturnType<typeof loadStructuredYDoc>> | null = null
  let content: StructuredDocumentProjection['content']
  let mergedYjsState: string
  try {
    loaded = await loadStructuredYDoc(documentId, admin)
    content = validateStructuredContent(
      yDocToProsemirrorJSON(
        loaded.ydoc,
        STRUCTURED_YJS_FRAGMENT,
      ) as StructuredDocumentProjection['content'],
    )
    mergedYjsState = encodeYjsUpdate(Y.encodeStateAsUpdate(loaded.ydoc))
    loaded.ydoc.destroy()
  } catch (error) {
    loaded?.ydoc.destroy()
    console.error('[structured] Supabase Yjs projection refresh failed:', error)
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(
        error instanceof Error ? error.message : undefined,
      )
    }
    return getStructuredProjection(documentId, admin)
  }

  const existing = loaded.projection
  const { data: sourceRow, error: sourceError } = await admin
    .from('documents')
    .select('source_format, source_markdown')
    .eq('id', documentId)
    .maybeSingle()
  if (
    sourceError &&
    sourceError.code !== 'PGRST204' &&
    !/source_format|source_markdown|schema cache|does not exist/i.test(
      sourceError.message || '',
    )
  ) {
    console.error('[structured] Markdown source metadata read failed:', sourceError)
  }
  const isMarkdownSource = sourceRow?.source_format === 'markdown'
  const theme = existing.theme || DEFAULT_STRUCTURED_THEME
  const now = new Date().toISOString()
  let compiledHtml: string
  let plainText: string
  try {
    compiledHtml = compileStructuredDocument(content, theme, document.title)
    plainText = structuredDocumentToPlainText(content)
  } catch (error) {
    await recordStructuredEditorEvent(admin, {
      documentId,
      type: 'compiler_failure',
      detail: {
        message: error instanceof Error ? error.message : 'Unknown error',
      },
    })
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(
        error instanceof Error ? error.message : 'Structured compiler failed.',
      )
    }
    return existing
  }
  const projection: StructuredDocumentProjection = {
    document_id: documentId,
    schema_version: STRUCTURED_SCHEMA_VERSION,
    content,
    theme,
    compiled_html: compiledHtml,
    plain_text: plainText,
    room_id: structuredRoomId(documentId),
    yjs_state: mergedYjsState,
    yjs_updated_at: options.yjsUpdatedAt || loaded.latestUpdateAt || now,
    liveblocks_updated_at: null,
    projected_at: now,
    created_at: existing?.created_at,
    updated_at: now,
  }

  const { error: projectionError } = await admin
    .from('structured_document_projections')
    .upsert(
      {
        document_id: projection.document_id,
        schema_version: projection.schema_version,
        content: projection.content,
        theme: projection.theme,
        compiled_html: projection.compiled_html,
        plain_text: projection.plain_text,
        room_id: projection.room_id,
        yjs_state: projection.yjs_state,
        yjs_updated_at: projection.yjs_updated_at,
        liveblocks_updated_at: projection.liveblocks_updated_at,
        projected_at: projection.projected_at,
        updated_at: now,
      },
      { onConflict: 'document_id' },
    )
  if (projectionError) {
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(projectionError.message)
    }
    console.error('[structured] projection write failed:', projectionError)
    return existing
  }

  const { error: updateError } = await admin
    .from('documents')
    .update({
      html_content: projection.compiled_html,
      updated_at: now,
      ...(isMarkdownSource
        ? {
            source_markdown: structuredContentToMarkdown(
              projection.content,
              typeof sourceRow.source_markdown === 'string'
                ? sourceRow.source_markdown
                : null,
            ),
            markdown_dialect: 'gfm',
          }
        : {}),
    })
    .eq('id', documentId)
  if (updateError) {
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(updateError.message)
    }
    console.error('[structured] document timestamp update failed:', updateError)
  }

  return projection
}

/**
 * Return the current Yjs state, optionally as a diff from a client state
 * vector. This is the reconnect/catch-up path; realtime Broadcast is only a
 * low-latency optimization and is never the durable source of truth.
 */
export async function getStructuredSyncState(options: {
  documentId: string
  admin?: AdminClient
  stateVectorBase64?: string | null
}): Promise<{
  updateBase64: string
  projectedAt: string
  yjsUpdatedAt: string | null
}> {
  const admin = options.admin || createAdminClient()
  const loaded = await loadStructuredYDoc(options.documentId, admin)
  let stateVector: Uint8Array | undefined
  if (options.stateVectorBase64) {
    try {
      stateVector = decodeYjsUpdate(options.stateVectorBase64)
    } catch {
      stateVector = undefined
    }
  }
  const update = stateVector
    ? Y.encodeStateAsUpdate(loaded.ydoc, stateVector)
    : Y.encodeStateAsUpdate(loaded.ydoc)
  loaded.ydoc.destroy()
  return {
    updateBase64: encodeYjsUpdate(update),
    projectedAt: loaded.projection.projected_at,
    yjsUpdatedAt:
      loaded.latestUpdateAt || loaded.projection.yjs_updated_at || null,
  }
}

/**
 * Validate and durably append one merged client update. The database trigger
 * broadcasts only after commit; the projection is then refreshed from the
 * complete durable log.
 */
export async function persistStructuredYjsUpdate(options: {
  documentId: string
  updateBase64: string
  userId?: string | null
  admin?: AdminClient
}): Promise<{
  updateHash: string
  projection: StructuredDocumentProjection
}> {
  const admin = options.admin || createAdminClient()
  let update: Uint8Array
  try {
    update = decodeYjsUpdate(options.updateBase64)
  } catch {
    throw new Error('The structured update is not valid base64.')
  }
  if (update.byteLength === 0 || update.byteLength > MAX_STRUCTURED_UPDATE_BYTES) {
    throw new Error(
      `Structured updates must be between 1 byte and ${MAX_STRUCTURED_UPDATE_BYTES} bytes.`,
    )
  }

  // Applying to an empty document is a cheap structural validity check.
  const validationDoc = new Y.Doc()
  try {
    Y.applyUpdate(validationDoc, update)
  } catch {
    throw new Error('The structured update is not valid Yjs data.')
  } finally {
    validationDoc.destroy()
  }

  const updateHash = createHash('sha256').update(update).digest('hex')
  const now = new Date().toISOString()
  const { error: insertError } = await admin
    .from('structured_document_updates')
    .upsert(
      {
        document_id: options.documentId,
        update_base64: encodeYjsUpdate(update),
        update_hash: updateHash,
        user_id: options.userId || null,
        created_at: now,
      },
      {
        onConflict: 'document_id,update_hash',
        ignoreDuplicates: true,
      },
    )
  if (insertError) throw insertError

  const projection = await refreshStructuredProjection(options.documentId, {
    admin,
    requireCurrent: true,
    yjsUpdatedAt: now,
  })
  if (!projection) {
    throw new StructuredProjectionUnavailableError(
      'The structured update was saved but could not be projected.',
    )
  }
  return { updateHash, projection }
}

/**
 * Replace a structured document through a Yjs transaction persisted in
 * Supabase. Connected clients receive the committed update through Broadcast
 * (or their reconnect poll) so version restore never overwrites state out of
 * band.
 */
export async function restoreStructuredContent(options: {
  documentId: string
  content: StructuredDocumentProjection['content']
  theme: StructuredDocumentTheme
  title: string
  admin?: AdminClient
  /** Optimistic guard for agent/API writes; version restores intentionally omit it. */
  expectedContent?: StructuredDocumentProjection['content']
  sourceFormat?: 'html' | 'markdown'
  sourceMarkdown?: string | null
}): Promise<StructuredDocumentProjection> {
  const admin = options.admin || createAdminClient()
  const content = validateStructuredContent(options.content)
  const loaded = await loadStructuredYDoc(options.documentId, admin)
  if (options.expectedContent) {
    const current = validateStructuredContent(
      yDocToProsemirrorJSON(
        loaded.ydoc,
        STRUCTURED_YJS_FRAGMENT,
      ) as StructuredDocumentProjection['content'],
    )
    if (JSON.stringify(current) !== JSON.stringify(options.expectedContent)) {
      loaded.ydoc.destroy()
      throw new StructuredContentConflictError()
    }
  }
  const before = Y.encodeStateVector(loaded.ydoc)
  prosemirrorToYXmlFragment(
    structuredSchema.nodeFromJSON(content),
    loaded.ydoc.getXmlFragment(STRUCTURED_YJS_FRAGMENT),
  )
  const update = Y.encodeStateAsUpdate(loaded.ydoc, before)
  loaded.ydoc.destroy()

  await persistStructuredYjsUpdate({
    documentId: options.documentId,
    updateBase64: encodeYjsUpdate(update),
    admin,
  })

  const { error: themeError } = await admin
    .from('structured_document_projections')
    .update({ theme: options.theme })
    .eq('document_id', options.documentId)
  if (themeError) throw themeError

  const { error: titleError } = await admin
    .from('documents')
    .update({
      title: options.title,
      ...(options.sourceFormat
        ? {
            source_format: options.sourceFormat,
            source_markdown:
              options.sourceFormat === 'markdown'
                ? options.sourceMarkdown || structuredContentToMarkdown(content)
                : null,
            markdown_dialect:
              options.sourceFormat === 'markdown' ? 'gfm' : null,
          }
        : {}),
    })
    .eq('id', options.documentId)
  if (titleError) throw titleError

  const projection = await refreshStructuredProjection(options.documentId, {
    admin,
    requireCurrent: true,
  })
  if (!projection) {
    throw new StructuredProjectionUnavailableError(
      'The restored document could not be projected.',
    )
  }
  return projection
}

import 'server-only'

import { Liveblocks } from '@liveblocks/node'
import { withProsemirrorDocument } from '@liveblocks/node-prosemirror'
import {
  compileStructuredDocument,
  structuredDocumentToPlainText,
} from '@html-docs/editor/structured/serializer'
import {
  createInitialStructuredContent,
  DEFAULT_STRUCTURED_THEME,
  STRUCTURED_SCHEMA_VERSION,
  type StructuredDocumentProjection,
  type StructuredDocumentTheme,
} from '@html-docs/editor/structured/types'
import {
  structuredSchema,
  validateStructuredContent,
} from '@html-docs/editor/structured/schema'
import { createAdminClient } from '@/lib/supabase/admin'
import { recordStructuredEditorEvent } from '@/lib/structured-events'

type AdminClient = ReturnType<typeof createAdminClient>

let liveblocksClient: Liveblocks | null | undefined

function getLiveblocksClient(): Liveblocks | null {
  if (liveblocksClient !== undefined) return liveblocksClient
  const secret = process.env.LIVEBLOCKS_SECRET_KEY
  liveblocksClient =
    secret && secret.startsWith('sk_') ? new Liveblocks({ secret }) : null
  return liveblocksClient
}

export function structuredRoomId(documentId: string): string {
  return `document-${documentId}`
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
    theme: {
      ...DEFAULT_STRUCTURED_THEME,
      ...((row.theme || {}) as Partial<StructuredDocumentTheme>),
    },
    compiled_html: String(row.compiled_html || ''),
    plain_text: String(row.plain_text || ''),
    room_id: String(row.room_id),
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
}): Promise<StructuredDocumentProjection> {
  const admin = options.admin || createAdminClient()
  const content = validateStructuredContent(createInitialStructuredContent())
  const theme = { ...DEFAULT_STRUCTURED_THEME, ...(options.theme || {}) }
  const now = new Date().toISOString()
  const projection: StructuredDocumentProjection = {
    document_id: options.documentId,
    schema_version: STRUCTURED_SCHEMA_VERSION,
    content,
    theme,
    compiled_html: compileStructuredDocument(content, theme, options.title),
    plain_text: structuredDocumentToPlainText(content),
    room_id: structuredRoomId(options.documentId),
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

/**
 * Fetch the authoritative Yjs/ProseMirror state and atomically replace the
 * Supabase projection. Explicit publish/export/version/AI-context reads call
 * this with requireCurrent=true; they fail closed instead of publishing stale
 * content when Liveblocks cannot be reached.
 */
export async function refreshStructuredProjection(
  documentId: string,
  options: {
    admin?: AdminClient
    requireCurrent?: boolean
    liveblocksUpdatedAt?: string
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

  const existing = await getStructuredProjection(documentId, admin)
  const liveblocks = getLiveblocksClient()
  if (!liveblocks) {
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(
        'Liveblocks is not configured; a current projection cannot be produced.',
      )
    }
    return existing
  }

  let content: StructuredDocumentProjection['content']
  try {
    const json = await withProsemirrorDocument(
      {
        roomId: structuredRoomId(documentId),
        client: liveblocks,
        schema: structuredSchema,
      },
      (api) => api.toJSON(),
    )
    content = validateStructuredContent(
      json as StructuredDocumentProjection['content'],
    )
  } catch (error) {
    console.error('[structured] Liveblocks projection refresh failed:', error)
    if (options.requireCurrent) {
      throw new StructuredProjectionUnavailableError(
        error instanceof Error ? error.message : undefined,
      )
    }
    return existing
  }

  const theme = existing?.theme || DEFAULT_STRUCTURED_THEME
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
    liveblocks_updated_at: options.liveblocksUpdatedAt || now,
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
 * Replace a structured document through the Liveblocks ProseMirror bridge.
 * This is reserved for explicit version restore. The bridge writes a Yjs
 * update, so connected clients converge and the replacement remains part of
 * collaborative state rather than silently overwriting the Supabase copy.
 */
export async function restoreStructuredContent(options: {
  documentId: string
  content: StructuredDocumentProjection['content']
  theme: StructuredDocumentTheme
  title: string
  admin?: AdminClient
}): Promise<StructuredDocumentProjection> {
  const admin = options.admin || createAdminClient()
  const liveblocks = getLiveblocksClient()
  if (!liveblocks) {
    throw new StructuredProjectionUnavailableError(
      'Liveblocks is not configured; this version cannot be restored safely.',
    )
  }
  const content = validateStructuredContent(options.content)

  await withProsemirrorDocument(
    {
      roomId: structuredRoomId(options.documentId),
      client: liveblocks,
      schema: structuredSchema,
    },
    (api) => api.setContent(content),
  )

  const { error: themeError } = await admin
    .from('structured_document_projections')
    .update({ theme: options.theme })
    .eq('document_id', options.documentId)
  if (themeError) throw themeError

  const { error: titleError } = await admin
    .from('documents')
    .update({ title: options.title })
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

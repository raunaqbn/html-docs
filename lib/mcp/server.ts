import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { NextRequest } from 'next/server'
import { resolveAccountAuth, resolveDocAuth, apiActor } from '@/app/api/v1/_auth'
import { createDocumentFromApi } from '@/lib/document-api-ops'
import {
  listDocumentBlocksAdmin,
  updateBlockContentAdmin,
} from '@/lib/block-api-ops'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import { retrieve } from '@/lib/search/retrieve'
import { listCommentsAdmin, createCommentAdmin } from '@/lib/comments-api-ops'
import { listVersionsAdmin, restoreVersionAdmin } from '@/lib/versions-api-ops'
import { importMeetingDocument } from '@/lib/integrations/meeting-import'

const MAX_PAGE_SIZE = 100

function result<T extends Record<string, unknown>>(value: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    structuredContent: value,
  }
}

function toolError(message: string) {
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true as const,
  }
}

function documentUrl(req: NextRequest, documentId: string): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '')
  const forwardedHost = req.headers.get('x-forwarded-host')
  const host = forwardedHost || req.headers.get('host') || req.nextUrl.host
  const proto =
    req.headers.get('x-forwarded-proto') ||
    (host.startsWith('localhost') ? 'http' : 'https')
  return `${configured || `${proto}://${host}`}/documents/${documentId}`
}

/** Build one request-scoped server. Tool handlers close over the authenticated request. */
export function createHtmlDocsMcpServer(req: NextRequest): McpServer {
  const server = new McpServer({
    name: 'HTML Docs',
    version: '1.0.0',
  })

  server.registerTool(
    'search',
    {
      title: 'Search HTML Docs',
      description:
        'Search the authenticated user’s HTML Docs. Use before fetch when the document ID is unknown.',
      inputSchema: {
        query: z.string().min(2).max(500).describe('Plain-language search query.'),
        limit: z.number().int().min(1).max(50).default(10),
      },
      outputSchema: {
        results: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            url: z.string().url(),
            snippet: z.string(),
            score: z.number(),
          }),
        ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ query, limit }) => {
      const auth = await resolveAccountAuth(req)
      if (!auth.ok) return toolError(auth.error)
      const hits = await retrieve(
        { kind: 'workspace', ownerId: auth.userId },
        query,
        limit,
      )
      return result({
        results: hits.map((hit) => ({
          id: hit.documentId,
          title: hit.title,
          url: documentUrl(req, hit.documentId),
          snippet: hit.snippet,
          score: hit.score,
        })),
      })
    },
  )

  server.registerTool(
    'fetch',
    {
      title: 'Fetch an HTML Doc',
      description:
        'Fetch a document’s current semantic editor state, including ordered editable blocks or structured JSON.',
      inputSchema: { id: z.string().uuid().describe('Document ID returned by search or list_documents.') },
      outputSchema: {
        id: z.string(),
        title: z.string(),
        url: z.string().url(),
        editor_engine: z.enum(['regions', 'structured']),
        content: z.unknown(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ id }) => {
      const auth = await resolveDocAuth(req, id, 'read')
      if (!auth.ok) return toolError(auth.error)

      if (auth.document.editor_engine === 'structured') {
        const projection = await refreshStructuredProjection(id, {
          admin: auth.admin,
          requireCurrent: true,
        })
        if (!projection) return toolError('Structured document state is unavailable.')
        return result({
          id,
          title: auth.document.title || 'Untitled',
          url: documentUrl(req, id),
          editor_engine: 'structured' as const,
          content: {
            schema_version: projection.schema_version,
            document: projection.content,
            theme: projection.theme,
            plain_text: projection.plain_text,
            updated_at: projection.updated_at || projection.projected_at,
          },
        })
      }

      const state = await listDocumentBlocksAdmin(auth.admin, id)
      if (!state) return toolError('Document not found.')
      return result({
        id,
        title: auth.document.title || 'Untitled',
        url: documentUrl(req, id),
        editor_engine: 'regions' as const,
        content: {
          blocks: state.blocks,
          offset_unit: 'visible UTF-16 characters inside block.content',
          updated_at: state.updated_at,
        },
      })
    },
  )

  server.registerTool(
    'list_documents',
    {
      title: 'List HTML Docs',
      description: 'List private documents owned by the authenticated user, newest first.',
      inputSchema: {
        limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(25),
        offset: z.number().int().min(0).default(0),
      },
      outputSchema: {
        documents: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            url: z.string().url(),
            visibility: z.string(),
            updated_at: z.string().nullable(),
          }),
        ),
        next_offset: z.number().nullable(),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ limit, offset }) => {
      const auth = await resolveAccountAuth(req)
      if (!auth.ok) return toolError(auth.error)
      const { data, error } = await auth.admin
        .from('documents')
        .select('id, title, visibility, updated_at')
        .eq('owner_id', auth.userId)
        .order('updated_at', { ascending: false })
        .range(offset, offset + limit - 1)
      if (error) return toolError('Unable to list documents.')
      const documents = (data || []).map((doc) => ({
        id: doc.id,
        title: doc.title || 'Untitled',
        url: documentUrl(req, doc.id),
        visibility: doc.visibility || 'private',
        updated_at: doc.updated_at,
      }))
      return result({
        documents,
        next_offset: documents.length === limit ? offset + limit : null,
      })
    },
  )

  server.registerTool(
    'create_document',
    {
      title: 'Create a Private HTML Doc',
      description:
        'Create a private collaborative document owned by the authenticated user from complete HTML.',
      inputSchema: {
        title: z.string().trim().min(1).max(200),
        html: z.string().min(1).max(2_000_000).describe('Complete HTML or an HTML fragment.'),
      },
      outputSchema: {
        id: z.string(),
        title: z.string(),
        url: z.string().url(),
        visibility: z.literal('private'),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ title, html }) => {
      const auth = await resolveAccountAuth(req)
      if (!auth.ok) return toolError(auth.error)
      const doc = await createDocumentFromApi(auth.admin, html, title, auth.userId)
      return result({
        id: doc.id,
        title: doc.title,
        url: documentUrl(req, doc.id),
        visibility: 'private' as const,
      })
    },
  )

  server.registerTool(
    'create_meeting_document',
    {
      title: 'Create or Sync Meeting Notes',
      description:
        'Create a private meeting-notes document, or update the same document when provider and external_id are repeated. Partial summary/transcript deliveries are merged.',
      inputSchema: {
        provider: z.enum(['granola', 'zoom', 'manual', 'mcp']).default('mcp'),
        external_id: z.string().trim().min(1).max(500),
        title: z.string().trim().min(1).max(300),
        occurred_at: z.string().datetime().optional(),
        source_url: z.string().url().optional(),
        summary_markdown: z.string().max(1_000_000).optional(),
        transcript: z.string().max(5_000_000).optional(),
        attendees: z.array(z.string().max(500)).max(1_000).optional(),
      },
      outputSchema: {
        document_id: z.string(),
        url: z.string().url(),
        created: z.boolean(),
        updated: z.boolean(),
        unchanged: z.boolean(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      const auth = await resolveAccountAuth(req)
      if (!auth.ok) return toolError(auth.error)
      const imported = await importMeetingDocument(auth.admin, auth.userId, {
        provider: input.provider,
        externalId: input.external_id,
        title: input.title,
        occurredAt: input.occurred_at,
        sourceUrl: input.source_url,
        summaryMarkdown: input.summary_markdown,
        transcript: input.transcript,
        attendees: input.attendees,
      })
      return result({
        document_id: imported.documentId,
        url: documentUrl(req, imported.documentId),
        created: imported.created,
        updated: imported.updated,
        unchanged: imported.unchanged,
      })
    },
  )

  server.registerTool(
    'update_block',
    {
      title: 'Update a Document Block',
      description:
        'Replace one editable region block. Call fetch first and use its exact region key.',
      inputSchema: {
        document_id: z.string().uuid(),
        region_key: z.string().min(1).max(200),
        content: z.string().max(1_000_000),
      },
      outputSchema: {
        document_id: z.string(),
        region_key: z.string(),
        updated: z.boolean(),
        url: z.string().url(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ document_id, region_key, content }) => {
      const auth = await resolveDocAuth(req, document_id, 'write')
      if (!auth.ok) return toolError(auth.error)
      if (auth.document.editor_engine === 'structured') {
        return toolError('update_block only supports region documents. Use the HTML Docs editor for structured documents.')
      }
      const updated = await updateBlockContentAdmin(
        auth.admin,
        document_id,
        region_key,
        content,
      )
      if (!updated.ok) return toolError(updated.error)
      return result({
        document_id,
        region_key,
        updated: true,
        url: documentUrl(req, document_id),
      })
    },
  )

  server.registerTool(
    'list_comments',
    {
      title: 'List Document Comments',
      description: 'List comment threads on a document.',
      inputSchema: {
        document_id: z.string().uuid(),
        resolved: z.enum(['all', 'true', 'false']).default('all'),
      },
      outputSchema: { comments: z.array(z.unknown()) },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ document_id, resolved }) => {
      const auth = await resolveDocAuth(req, document_id, 'read')
      if (!auth.ok) return toolError(auth.error)
      return result({
        comments: await listCommentsAdmin(auth.admin, document_id, { resolved }),
      })
    },
  )

  server.registerTool(
    'add_comment',
    {
      title: 'Add a Document Comment',
      description: 'Add a new comment, optionally anchored to an exact region returned by fetch.',
      inputSchema: {
        document_id: z.string().uuid(),
        content: z.string().trim().min(1).max(20_000),
        region_key: z.string().min(1).max(200).optional(),
        selected_text: z.string().max(2_000).optional(),
      },
      outputSchema: { comment: z.unknown() },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ document_id, content, region_key, selected_text }) => {
      const auth = await resolveDocAuth(req, document_id, 'write')
      if (!auth.ok) return toolError(auth.error)
      if (region_key) {
        const { data: region } = await auth.admin
          .from('editable_regions')
          .select('region_key')
          .eq('document_id', document_id)
          .eq('region_key', region_key)
          .maybeSingle()
        if (!region) return toolError('The supplied region does not belong to this document.')
      }
      const comment = await createCommentAdmin(
        auth.admin,
        document_id,
        { content, regionKey: region_key, selectedText: selected_text },
        apiActor(auth),
      )
      if (!comment) return toolError('Unable to create comment.')
      return result({ comment })
    },
  )

  server.registerTool(
    'list_versions',
    {
      title: 'List Document Versions',
      description: 'List recovery versions for a document, newest first.',
      inputSchema: { document_id: z.string().uuid() },
      outputSchema: { versions: z.array(z.unknown()) },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ document_id }) => {
      const auth = await resolveDocAuth(req, document_id, 'read')
      if (!auth.ok) return toolError(auth.error)
      const versions = await listVersionsAdmin(auth.admin, document_id)
      return result({
        versions: versions.map(({ snapshot: _snapshot, ...version }) => version),
      })
    },
  )

  server.registerTool(
    'restore_version',
    {
      title: 'Restore a Document Version',
      description:
        'Restore an earlier version. The current state is checkpointed first, so the restore can be undone.',
      inputSchema: {
        document_id: z.string().uuid(),
        version_id: z.string().uuid(),
      },
      outputSchema: {
        document_id: z.string(),
        restored: z.boolean(),
        url: z.string().url(),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ document_id, version_id }) => {
      const auth = await resolveDocAuth(req, document_id, 'write')
      if (!auth.ok) return toolError(auth.error)
      const restored = await restoreVersionAdmin(
        auth.admin,
        document_id,
        version_id,
        { name: auth.agentName, userId: auth.userId, type: auth.actorType },
      )
      if (!restored) return toolError('Version not found or could not be restored.')
      return result({
        document_id,
        restored: true,
        url: documentUrl(req, document_id),
      })
    },
  )

  return server
}

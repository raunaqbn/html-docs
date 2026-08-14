/**
 * Retrieval seam for search + AI grounding. Callers depend on this
 * interface only. Workspace and owner scopes use hybrid pgvector + Postgres
 * FTS when the semantic migrations are installed, and fall back to the legacy
 * search_pages FTS RPC when embeddings are unavailable.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { embedText, toVectorLiteral } from '@/lib/ai/embeddings'

export interface RetrievedChunk {
  documentId: string
  title: string
  /** Canonical URL for the hit ('' when the doc isn't published anywhere). */
  url: string
  snippet: string
  score: number
}

export type RetrieveScope =
  | { kind: 'site'; siteId: string; siteSlug: string }
  | { kind: 'workspace'; ownerId: string }
  // Org-scoped shared workspace — hybrid (vector + FTS) over document_chunks.
  // Membership MUST be checked by the caller before calling retrieve().
  | { kind: 'workspace-org'; workspaceId: string }

export async function retrieve(
  scope: RetrieveScope,
  query: string,
  limit = 20,
): Promise<RetrievedChunk[]> {
  const q = query.trim()
  if (q.length < 2) return []

  const admin = createAdminClient()

  // Org workspace: semantic + keyword hybrid over embedded chunks.
  if (scope.kind === 'workspace-org') {
    const semantic = await hybridRetrieve(admin, {
      rpc: 'search_workspace_chunks',
      args: { p_workspace_id: scope.workspaceId },
      fallbackArgs: { p_workspace_id: scope.workspaceId, p_owner_id: null },
      query: q,
      limit,
    })
    return semantic ?? []
  }

  // Personal/owner search uses the same semantic index as team workspaces.
  // Deployments that have not applied search_workspace.sql yet transparently
  // fall through to region-level FTS below.
  if (scope.kind === 'workspace') {
    const semantic = await hybridRetrieve(admin, {
      rpc: 'search_owner_chunks',
      args: { p_owner_id: scope.ownerId },
      fallbackArgs: { p_workspace_id: null, p_owner_id: scope.ownerId },
      query: q,
      limit,
    })
    if (semantic?.length) return semantic
  }

  const { data, error } = await admin.rpc('search_pages', {
    p_query: q,
    p_site_id: scope.kind === 'site' ? scope.siteId : null,
    p_owner_id: scope.kind === 'workspace' ? scope.ownerId : null,
    p_limit: limit,
  })
  if (error) {
    // Fails open to empty results (e.g. search_fts.sql not applied yet).
    console.error('[retrieve] search_pages rpc error:', error.message)
    return []
  }

  type Row = {
    document_id: string
    title: string | null
    page_slug: string | null
    site_id: string | null
    published_slug: string | null
    score: number
    snippet: string | null
  }

  return ((data ?? []) as Row[]).map((row) => ({
    documentId: row.document_id,
    title: row.title || 'Untitled',
    url: urlFor(row, scope),
    snippet: stripHeadlineMarkup(row.snippet ?? ''),
    score: row.score,
  }))
}

type HybridRow = {
  document_id: string
  title: string | null
  snippet: string | null
  score: number
}

async function hybridRetrieve(
  admin: ReturnType<typeof createAdminClient>,
  options: {
    rpc: 'search_workspace_chunks' | 'search_owner_chunks'
    args: Record<string, string>
    fallbackArgs: { p_workspace_id: string | null; p_owner_id: string | null }
    query: string
    limit: number
  },
): Promise<RetrievedChunk[] | null> {
  let embedding: number[]
  try {
    embedding = await embedText(options.query)
  } catch (error) {
    console.error('[retrieve] query embed failed, using FTS fallback:', error)
    return keywordChunkRetrieve(admin, options.fallbackArgs, options.query, options.limit)
  }

  const { data, error } = await admin.rpc(options.rpc, {
    ...options.args,
    p_query_embedding: toVectorLiteral(embedding),
    p_query_text: options.query,
    p_limit: options.limit,
  })
  if (error) {
    console.error(`[retrieve] ${options.rpc} rpc error:`, error.message)
    return keywordChunkRetrieve(admin, options.fallbackArgs, options.query, options.limit)
  }

  return ((data ?? []) as HybridRow[]).map((row) => ({
    documentId: row.document_id,
    title: row.title || 'Untitled',
    url: `/d/${row.document_id}`,
    snippet: stripHeadlineMarkup(row.snippet ?? ''),
    score: row.score,
  }))
}

async function keywordChunkRetrieve(
  admin: ReturnType<typeof createAdminClient>,
  scope: { p_workspace_id: string | null; p_owner_id: string | null },
  query: string,
  limit: number,
): Promise<RetrievedChunk[] | null> {
  const { data, error } = await admin.rpc('search_knowledge_chunks_keyword', {
    ...scope,
    p_query_text: query,
    p_limit: limit,
  })
  if (error) {
    console.error('[retrieve] keyword chunk fallback failed:', error.message)
    return null
  }
  return ((data ?? []) as HybridRow[]).map((row) => ({
    documentId: row.document_id,
    title: row.title || 'Untitled',
    url: `/d/${row.document_id}`,
    snippet: stripHeadlineMarkup(row.snippet ?? ''),
    score: row.score,
  }))
}

/** Snippet with ts_headline's <b> markers preserved (for UI rendering). */
export function retrieveSnippetHtml(snippet: string): string {
  // ts_headline emits <b>…</b> around matches; everything else was
  // tag-stripped before indexing, so allowing <b> through is safe.
  return snippet
}

function urlFor(
  row: {
    page_slug: string | null
    site_id: string | null
    published_slug: string | null
  },
  scope: RetrieveScope,
): string {
  if (scope.kind === 'site' && row.page_slug) {
    return `/site/${encodeURIComponent(scope.siteSlug)}/${encodeURIComponent(row.page_slug)}`
  }
  if (row.published_slug) {
    return `/site/${encodeURIComponent(row.published_slug)}`
  }
  return ''
}

function stripHeadlineMarkup(snippet: string): string {
  return snippet
}

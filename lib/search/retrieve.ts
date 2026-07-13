/**
 * Retrieval seam for search + AI grounding. Callers depend on this
 * interface only — the current implementation is Postgres FTS via the
 * search_pages RPC (scripts/sql/search_fts.sql); swapping in pgvector/
 * embeddings later changes this file, not the callers.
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
    let embedding: number[]
    try {
      embedding = await embedText(q)
    } catch (e) {
      console.error('[retrieve] query embed failed:', e)
      return []
    }
    const { data, error } = await admin.rpc('search_workspace_chunks', {
      p_workspace_id: scope.workspaceId,
      p_query_embedding: toVectorLiteral(embedding),
      p_query_text: q,
      p_limit: limit,
    })
    if (error) {
      // Fails open (e.g. search_workspace.sql / document_chunks.sql not applied).
      console.error('[retrieve] search_workspace_chunks rpc error:', error.message)
      return []
    }
    type WRow = {
      document_id: string
      title: string | null
      snippet: string | null
      score: number
    }
    return ((data ?? []) as WRow[]).map((row) => ({
      documentId: row.document_id,
      title: row.title || 'Untitled',
      url: `/d/${row.document_id}`,
      snippet: stripHeadlineMarkup(row.snippet ?? ''),
      score: row.score,
    }))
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

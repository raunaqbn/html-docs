/**
 * Workspace semantic indexer — turns workspace documents into embedded chunks
 * (document_chunks) for hybrid search. Runs from the cron worker
 * (app/api/cron/workspace-index); Postgres triggers can't call an embedding
 * API, so indexing is this pull-based pipeline.
 *
 * Each pass drains pending workspace_index_jobs, then reconciles documents that
 * have no chunks yet. Personal documents are indexed too so an account-level
 * agent gets the same semantic retrieval quality as a shared workspace.
 *
 * Server-only.
 */

import 'server-only'
import type { createAdminClient } from '@/lib/supabase/admin'
import { getRenderedHtml } from '@/lib/actions/documents'
import { embedTexts, toVectorLiteral } from '@/lib/ai/embeddings'
import {
  chunkText,
  repairUnpairedSurrogates,
  retryDelaySeconds,
} from '@/lib/search/indexing'

type AdminClient = ReturnType<typeof createAdminClient>

// Bounds keep a single serverless run inside the memory/time budget.
const MAX_DOCS_PER_RUN = 20
// 200 overlapping ~500-token chunks cover roughly 100k tokens per document.
// Embedding requests are batched in lib/ai/embeddings.ts.
const MAX_CHUNKS_PER_DOC = 200

/** Strip HTML to plain text for embedding (mirrors the SQL strip, in TS). */
function stripHtml(html: string): string {
  return repairUnpairedSurrogates(html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim())
}

/**
 * Re-chunk + re-embed one document and replace its chunk rows. Returns the
 * number of chunks written (0 if the doc has no indexable text).
 */
export async function reindexDocument(
  admin: AdminClient,
  doc: { id: string; workspace_id: string | null },
): Promise<number> {
  const text = stripHtml(await getRenderedHtml(doc.id))
  const chunks = chunkText(text).slice(0, MAX_CHUNKS_PER_DOC)

  if (chunks.length === 0) {
    const { error } = await admin.from('document_chunks').upsert(
      {
        document_id: doc.id,
        workspace_id: doc.workspace_id,
        chunk_index: 0,
        content: '',
        embedding: null,
      },
      { onConflict: 'document_id,chunk_index' },
    )
    if (error) throw new Error(error.message)
    await admin
      .from('document_chunks')
      .delete()
      .eq('document_id', doc.id)
      .gte('chunk_index', 1)
    return 0
  }

  // Generate every embedding before touching the last known-good index. A
  // transient provider failure therefore leaves existing search results live.
  const embeddings = await embedTexts(chunks)
  const rows = chunks.map((content, i) => ({
    document_id: doc.id,
    workspace_id: doc.workspace_id,
    chunk_index: i,
    content,
    // pgvector accepts the `[..]` literal as text; the tsv column is filled by
    // the document_chunks_tsv_trigger.
    embedding: toVectorLiteral(embeddings[i]),
  }))
  const { error } = await admin
    .from('document_chunks')
    .upsert(rows, { onConflict: 'document_id,chunk_index' })
  if (error) throw new Error(error.message)
  // Remove only stale tail rows after the replacement batch has succeeded.
  await admin
    .from('document_chunks')
    .delete()
    .eq('document_id', doc.id)
    .gte('chunk_index', rows.length)
  return rows.length
}

export interface IndexRunResult {
  indexed: number
  docs: string[]
}

/**
 * One indexer pass: drain pending jobs, then reconcile un-indexed workspace
 * docs. Bounded by MAX_DOCS_PER_RUN.
 */
export async function runWorkspaceIndex(admin: AdminClient): Promise<IndexRunResult> {
  const toIndex = new Map<string, string | null>() // documentId -> workspace_id
  const jobIds: string[] = []

  // 1. Pending queue jobs whose backoff has elapsed.
  const { data: jobs } = await admin
    .from('workspace_index_jobs')
    .select('id, document_id, workspace_id, attempts')
    .eq('state', 'pending')
    .lte('run_after', new Date().toISOString())
    .limit(MAX_DOCS_PER_RUN)
  for (const j of jobs ?? []) {
    toIndex.set(j.document_id, j.workspace_id)
    jobIds.push(j.id)
  }

  // 2. Reconcile: any document with no chunks yet (initial indexing for both
  // personal and workspace knowledge).
  if (toIndex.size < MAX_DOCS_PER_RUN) {
    const { data: docs, error: missingDocsError } = await admin.rpc(
      'list_unindexed_knowledge_documents',
      { p_limit: MAX_DOCS_PER_RUN - toIndex.size },
    )
    // Compatibility fallback for a deployment while the RPC migration rolls
    // out. The exact RPC path above is what advances through very large sets.
    const fallback = missingDocsError
      ? await admin
          .from('documents')
          .select('id, workspace_id')
          .limit(MAX_DOCS_PER_RUN * 5)
      : null
    for (const d of docs ?? fallback?.data ?? []) {
      if (toIndex.size >= MAX_DOCS_PER_RUN) break
      if (toIndex.has(d.id)) continue
      if (!missingDocsError) {
        toIndex.set(d.id, d.workspace_id)
        continue
      }
      const { count } = await admin
          .from('document_chunks')
          .select('id', { count: 'exact', head: true })
          .eq('document_id', d.id)
      if (!count) toIndex.set(d.id, d.workspace_id)
    }
  }

  const indexed: string[] = []
  const failedJobDocs = new Set<string>()
  for (const [documentId, workspaceId] of toIndex) {
    try {
      await reindexDocument(admin, { id: documentId, workspace_id: workspaceId })
      indexed.push(documentId)
    } catch (e) {
      console.error('[workspace-index] failed for', documentId, e)
      failedJobDocs.add(documentId)
    }
  }

  // Settle drained jobs: done unless the doc failed this run.
  if (jobIds.length) {
    const doneIds = (jobs ?? [])
      .filter((j) => !failedJobDocs.has(j.document_id))
      .map((j) => j.id)
    const errIds = (jobs ?? [])
      .filter((j) => failedJobDocs.has(j.document_id))
      .map((j) => j.id)
    if (doneIds.length) {
      await admin.from('workspace_index_jobs').update({ state: 'done' }).in('id', doneIds)
    }
    for (const id of errIds) {
      const job = (jobs ?? []).find((candidate) => candidate.id === id)
      const attempts = Number(job?.attempts ?? 0) + 1
      const terminal = attempts >= 5
      await admin
        .from('workspace_index_jobs')
        .update({
          state: terminal ? 'error' : 'pending',
          attempts,
          run_after: new Date(
            Date.now() + retryDelaySeconds(attempts) * 1000,
          ).toISOString(),
        })
        .eq('id', id)
    }
  }

  return { indexed: indexed.length, docs: indexed }
}

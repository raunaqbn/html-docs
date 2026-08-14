/**
 * Version operations for the v1 collaboration API.
 *
 * A plain module — NOT 'use server' — mirroring lib/document-api-ops.ts.
 * Runs with the Supabase admin client and does NO per-user auth check;
 * the API routes that import it run `resolveDocAuth` first. The
 * session-gated equivalents live in lib/actions/versions.ts.
 *
 * Snapshot helpers (dedup, region paging, prune) are shared via
 * lib/version-shape.ts so this module and versions.ts stay in lockstep.
 */

import type { createAdminClient } from '@/lib/supabase/admin'
import {
  type DocumentVersion,
  type VersionSnapshot,
  snapshotsEqual,
  fetchAllVersionRegions,
  insertVersionRegions,
  pruneAutoVersions,
} from '@/lib/version-shape'
import { bustDocumentCache } from '@/lib/document-cache'
import { insertRowWithFallback } from '@/lib/db-insert-fallback'
import {
  refreshStructuredProjection,
  restoreStructuredContent,
} from '@/lib/structured-documents'
import { structuredContentToMarkdown } from '@html-docs/editor/structured/markdown'

type AdminClient = ReturnType<typeof createAdminClient>

/** Identity attributed to a version captured via the API. */
export interface ApiVersionAuthor {
  name: string
  /** Credential owner's user id — recorded as created_by for user actors. */
  userId?: string | null
  /** 'user' = human persona (device session): the version is recorded as
   *  the account's own (author_type 'human', created_by set) instead of
   *  as an agent. Defaults to 'agent'. */
  type?: 'agent' | 'user'
}

/** List a document's versions, newest first. */
export async function listVersionsAdmin(
  admin: AdminClient,
  documentId: string,
): Promise<DocumentVersion[]> {
  // `select('*')` rather than an explicit column list so a deployment
  // that hasn't run the author_type migration still returns rows
  // (the missing fields just read back undefined and default to 'human').
  const { data, error } = await admin
    .from('document_versions')
    .select('*')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })

  if (error || !data) {
    console.error('[versions-api-ops] list error:', error)
    return []
  }

  const rows = data as Array<{
    id: string
    document_id: string
    version_number: number
    name: string | null
    snapshot: VersionSnapshot
    editor_engine?: 'regions' | 'structured' | null
    created_by: string | null
    created_at: string
    author_type: 'human' | 'agent' | null
    agent_name: string | null
  }>

  // Resolve display names for human creators.
  const userIds = Array.from(
    new Set(rows.map((r) => r.created_by).filter(Boolean)),
  ) as string[]
  let userMap: Record<string, string> = {}
  if (userIds.length > 0) {
    const { data: users } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', userIds)
    if (users) {
      userMap = (users as Array<{ id: string; display_name: string | null; email: string | null }>).reduce(
        (acc, u) => {
          acc[u.id] = u.display_name || u.email?.split('@')[0] || 'Unknown'
          return acc
        },
        {} as Record<string, string>,
      )
    }
  }

  return rows.map((v) => ({
    id: v.id,
    document_id: v.document_id,
    version_number: v.version_number,
    name: v.name,
    snapshot: v.snapshot,
    editor_engine:
      v.editor_engine === 'structured' ? 'structured' : 'regions',
    created_by: v.created_by,
    created_at: v.created_at,
    author_type: v.author_type === 'agent' ? 'agent' : 'human',
    agent_name: v.agent_name ?? null,
    created_by_name:
      v.author_type === 'agent'
        ? v.agent_name || 'Agent'
        : v.created_by
          ? userMap[v.created_by] || 'Unknown User'
          : 'Anonymous',
  }))
}

/** Build a snapshot of the document's current state. */
async function buildSnapshot(
  admin: AdminClient,
  documentId: string,
): Promise<VersionSnapshot | null> {
  const { data: document } = await admin
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .maybeSingle()
  if (!document) return null

  if (document.editor_engine === 'structured') {
    try {
      const projection = await refreshStructuredProjection(documentId, {
        admin,
        requireCurrent: true,
      })
      if (!projection) return null
      return {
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
      console.error('[versions-api-ops] structured projection error:', error)
      return null
    }
  }

  const regions = await fetchAllVersionRegions(admin, documentId)
  return {
    editor_engine: 'regions',
    title: document.title,
    html_content: document.html_content,
    regions: regions.map((r) => ({ region_key: r.region_key, content: r.content })),
  }
}

/**
 * Capture a version of the document's current state, attributed to an
 * agent. By default, skips a duplicate auto-capture when nothing changed
 * since the latest version (matching `createVersion` in versions.ts);
 * naming an unchanged document renames the latest version in place.
 * `forceNew` is reserved for recovery checkpoints that must remain distinct.
 */
export async function createVersionAdmin(
  admin: AdminClient,
  documentId: string,
  opts: {
    name?: string
    author: ApiVersionAuthor
    /**
     * Always insert a distinct snapshot, even when the latest version has
     * identical content. Destructive agent workflows use this so a named,
     * attributable recovery point is guaranteed before every mutation.
     */
    forceNew?: boolean
  },
): Promise<DocumentVersion | null> {
  const snapshot = await buildSnapshot(admin, documentId)
  if (!snapshot) return null

  const trimmedName = opts.name?.trim() || null
  const agentName = opts.author.name
  const isUserActor = opts.author.type === 'user'
  // For the immediate response: resolve the human display name when the
  // row belongs to the acting user (list reads resolve via the users table).
  const humanNameFor = (row: { created_by: string | null }) =>
    isUserActor && row.created_by && row.created_by === opts.author.userId
      ? opts.author.name
      : undefined

  const { data: latestRows } = await admin
    .from('document_versions')
    .select('*')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)

  const latest = latestRows?.[0] as
    | {
        id: string
        version_number: number
        name: string | null
        snapshot: VersionSnapshot
        created_by: string | null
        created_at: string
        author_type: 'human' | 'agent' | null
        agent_name: string | null
      }
    | undefined

  if (!opts.forceNew && latest && snapshotsEqual(latest.snapshot, snapshot)) {
    if (trimmedName && trimmedName !== latest.name) {
      const { data: renamed } = await admin
        .from('document_versions')
        .update({ name: trimmedName })
        .eq('id', latest.id)
        .select('*')
        .single()
      if (renamed) return toDocumentVersion(renamed, humanNameFor(renamed))
    }
    return toDocumentVersion(
      { ...latest, document_id: documentId },
      humanNameFor(latest),
    )
  }

  const nextVersion = (latest?.version_number || 0) + 1
  // name / author_type / agent_name are added by later migrations; drop
  // any the deployed schema is missing rather than failing the capture.
  const { data: created, error, droppedColumns } = await insertRowWithFallback<{
    id: string
    document_id: string
    version_number: number
    name: string | null
    snapshot: VersionSnapshot
    editor_engine?: 'regions' | 'structured' | null
    created_by: string | null
    created_at: string
    author_type: 'human' | 'agent' | null
    agent_name: string | null
  }>(
    admin,
    'document_versions',
    {
      document_id: documentId,
      version_number: nextVersion,
      name: trimmedName,
      snapshot,
      editor_engine:
        snapshot.editor_engine === 'structured' ? 'structured' : 'regions',
      // A user actor (device session) records the version as the account's
      // own; an agent actor keeps the distinct agent identity.
      created_by: isUserActor ? (opts.author.userId ?? null) : null,
      author_type: isUserActor ? 'human' : 'agent',
      agent_name: isUserActor ? null : agentName,
    },
    ['name', 'author_type', 'agent_name', 'editor_engine'],
  )
  if (droppedColumns.length > 0) {
    console.warn(
      `[versions-api-ops] document_versions is missing column(s): ${droppedColumns.join(', ')} — ` +
        'version saved without them. Run the pending scripts/sql migration.',
    )
  }
  if (error || !created) {
    console.error('[versions-api-ops] create error:', error)
    return null
  }

  if (!trimmedName) {
    void pruneAutoVersions(documentId, admin).catch((e) =>
      console.error('[versions-api-ops] prune error:', e),
    )
  }
  return toDocumentVersion(created, humanNameFor(created))
}

/**
 * Restore the document to a version. Captures the current state as a new
 * version first (so the restore itself is undoable), then overwrites the
 * document + its regions from the target snapshot.
 */
export async function restoreVersionAdmin(
  admin: AdminClient,
  documentId: string,
  versionId: string,
  author: ApiVersionAuthor,
): Promise<boolean> {
  // Checkpoint the current state before overwriting it.
  await createVersionAdmin(admin, documentId, { author })

  const { data: version } = await admin
    .from('document_versions')
    .select('snapshot, editor_engine')
    .eq('id', versionId)
    .eq('document_id', documentId)
    .maybeSingle()
  if (!version) return false

  const snapshot = version.snapshot as VersionSnapshot

  if (
    version.editor_engine === 'structured' ||
    snapshot.editor_engine === 'structured'
  ) {
    if (snapshot.editor_engine !== 'structured') return false
    try {
      await restoreStructuredContent({
        documentId,
        content: snapshot.content,
        theme: snapshot.theme,
        title: snapshot.title,
        sourceFormat: snapshot.source_format,
        sourceMarkdown: snapshot.source_markdown,
        admin,
      })
      await bustDocumentCache(documentId)
      return true
    } catch (error) {
      console.error('[versions-api-ops] structured restore error:', error)
      return false
    }
  }

  const { error: updateError } = await admin
    .from('documents')
    .update({
      title: snapshot.title,
      html_content: snapshot.html_content,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  if (updateError) {
    console.error('[versions-api-ops] restore document error:', updateError)
    return false
  }

  const { error: deleteError } = await admin
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  if (deleteError) {
    console.error('[versions-api-ops] restore delete regions error:', deleteError)
    return false
  }

  if (snapshot.regions.length > 0) {
    try {
      await insertVersionRegions(
        admin,
        snapshot.regions.map((r) => ({
          document_id: documentId,
          region_key: r.region_key,
          content: r.content,
        })),
      )
    } catch (error) {
      console.error('[versions-api-ops] restore insert regions error:', error)
      return false
    }
  }

  await bustDocumentCache(documentId)
  return true
}

/** Shape a raw version row into the UI `DocumentVersion`. `humanName` is
 *  an already-resolved display name for a human-authored row (list reads
 *  resolve it from the users table instead). */
function toDocumentVersion(
  row: {
    id: string
    document_id: string
    version_number: number
    name: string | null
    snapshot: VersionSnapshot
    created_by: string | null
    created_at: string
    author_type: 'human' | 'agent' | null
    agent_name: string | null
  },
  humanName?: string,
): DocumentVersion {
  const authorType: 'human' | 'agent' = row.author_type === 'agent' ? 'agent' : 'human'
  return {
    id: row.id,
    document_id: row.document_id,
    version_number: row.version_number,
    name: row.name,
    snapshot: row.snapshot,
    created_by: row.created_by,
    created_at: row.created_at,
    author_type: authorType,
    agent_name: row.agent_name ?? null,
    created_by_name:
      authorType === 'agent' ? row.agent_name || 'Agent' : humanName ?? 'Anonymous',
  }
}

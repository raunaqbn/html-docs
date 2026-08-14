import type { JSONContent } from '@tiptap/core'
import type { StructuredDocumentTheme } from '../structured/types'

/**
 * Version shape + snapshot helpers shared between the session-gated
 * version actions (lib/actions/versions.ts) and the API-path version ops
 * (lib/versions-api-ops.ts).
 *
 * A plain module — no auth — so both a 'use server' module and a plain
 * module can import these without turning them into RPC endpoints.
 */

export const REGIONS_PAGE_SIZE = 1000
export const REGIONS_INSERT_BATCH = 500
/**
 * Cap on auto-captured (unnamed) versions kept per document. Named
 * versions and the single most-recent version are never pruned.
 */
export const MAX_AUTO_VERSIONS = 30

export type RegionsVersionSnapshot = {
  editor_engine?: 'regions'
  title: string
  html_content: string
  regions: Array<{ region_key: string; content: string }>
}

export type StructuredVersionSnapshot = {
  editor_engine: 'structured'
  title: string
  // Retained in both variants so older desktop/read-only consumers can
  // display a compiled fallback without understanding ProseMirror.
  html_content: string
  regions: []
  schema_version: number
  content: JSONContent
  theme: StructuredDocumentTheme
  source_format?: 'html' | 'markdown'
  source_markdown?: string | null
  markdown_dialect?: 'gfm' | null
}

export type VersionSnapshot =
  | RegionsVersionSnapshot
  | StructuredVersionSnapshot

export interface DocumentVersion {
  id: string
  document_id: string
  version_number: number
  editor_engine?: 'regions' | 'structured'
  /** User-given name. Null = auto-captured (UI shows a timestamp label). */
  name: string | null
  snapshot: VersionSnapshot
  created_by: string | null
  created_by_name: string
  created_at: string
  /** 'human' = captured by a signed-in user; 'agent' = captured via the API. */
  author_type: 'human' | 'agent'
  /** The agent's display name when author_type === 'agent'. */
  agent_name: string | null
}

/** Minimal Supabase-client shape these helpers need. */
export type SupabaseLike = { from: (table: string) => any }

/**
 * True when two snapshots are byte-for-byte the same document — used to
 * skip an auto-capture that wouldn't record any actual change.
 */
export function snapshotsEqual(a: VersionSnapshot, b: VersionSnapshot): boolean {
  if (a.editor_engine === 'structured' || b.editor_engine === 'structured') {
    if (a.editor_engine !== 'structured' || b.editor_engine !== 'structured') {
      return false
    }
    return (
      a.title === b.title &&
      a.schema_version === b.schema_version &&
      JSON.stringify(a.content) === JSON.stringify(b.content) &&
      JSON.stringify(a.theme) === JSON.stringify(b.theme) &&
      a.source_format === b.source_format &&
      a.source_markdown === b.source_markdown
    )
  }
  if (a.title !== b.title || a.html_content !== b.html_content) return false
  if (a.regions.length !== b.regions.length) return false
  const norm = (regions: VersionSnapshot['regions']) =>
    regions
      .map((r) => `${r.region_key} ${r.content}`)
      .sort()
      .join('')
  return norm(a.regions) === norm(b.regions)
}

/** Page through `editable_regions` (Supabase caps a single query at 1000 rows). */
export async function fetchAllVersionRegions(
  client: SupabaseLike,
  documentId: string,
): Promise<Array<{ region_key: string; content: string }>> {
  const all: Array<{ region_key: string; content: string }> = []
  let from = 0

  while (true) {
    const { data, error } = await client
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)

    if (error) throw error
    if (!data || data.length === 0) break

    all.push(...data)
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }

  return all
}

/** Insert region rows in chunks to stay under the ~1 MB request body limit. */
export async function insertVersionRegions(
  client: SupabaseLike,
  rows: Array<{ document_id: string; region_key: string; content: string }>,
) {
  for (let i = 0; i < rows.length; i += REGIONS_INSERT_BATCH) {
    const { error } = await client
      .from('editable_regions')
      .insert(rows.slice(i, i + REGIONS_INSERT_BATCH))
    if (error) throw error
  }
}

/**
 * Trim auto-captured (unnamed) versions to MAX_AUTO_VERSIONS, newest
 * kept. Named versions and the single most-recent version are always
 * kept. Internal — callers are already access-gated.
 */
export async function pruneAutoVersions(documentId: string, admin: SupabaseLike) {
  const { data: rows, error } = await admin
    .from('document_versions')
    .select('id, name')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
  if (error || !rows) return

  const list = rows as Array<{ id: string; name: string | null }>
  const latestId = list[0]?.id
  const surplus = list
    .filter((v) => !v.name && v.id !== latestId)
    .slice(MAX_AUTO_VERSIONS)
  if (surplus.length === 0) return

  await admin
    .from('document_versions')
    .delete()
    .in('id', surplus.map((v) => v.id))
}

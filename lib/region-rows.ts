import type { createAdminClient } from '@/lib/supabase/admin'
import type { EditableRegion } from '@/lib/types'
import { readPages } from './db-pages'

type Client = ReturnType<typeof createAdminClient>
type Content = Pick<EditableRegion, 'region_key' | 'content'>
type Insert = Content & { document_id: string }

// Avoid transferring full-text search vectors with every editor snapshot.
const EDITOR_COLUMNS = 'id, document_id, region_key, content, created_at, updated_at'

export function fetchAllRegions<T extends Content = Content>(
  client: Client,
  documentId: string,
  columns = 'region_key, content',
): Promise<T[]> {
  return readPages<T>((from, to) => client
    .from('editable_regions')
    .select(columns === '*' ? EDITOR_COLUMNS : columns)
    .eq('document_id', documentId)
    .order('region_key')
    .range(from, to)
    .returns<T[]>())
}

export function* regionBatches(rows: Insert[]) {
  let batch: Insert[] = []
  let bytes = 2 // JSON array brackets
  for (const row of rows) {
    const size = Buffer.byteLength(JSON.stringify(row)) + 1
    if (batch.length && (batch.length >= 500 || bytes + size > 950_000)) {
      yield batch
      batch = []
      bytes = 2
    }
    // A single large region cannot be split without changing its identity.
    batch.push(row)
    bytes += size
  }
  if (batch.length) yield batch
}

export async function insertRegionsBatched(client: Client, rows: Insert[]) {
  for (const batch of regionBatches(rows)) {
    const { error } = await client.from('editable_regions').insert(batch)
    if (error) throw error
  }
}

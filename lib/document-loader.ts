/**
 * Uncached document snapshot loader.
 *
 * This is a plain server module (not a `use server` action). It reads with
 * the Supabase admin client and performs NO per-user auth check; callers
 * (the editor page, `getDocumentCached`) apply their own visibility checks
 * before rendering anything it returns.
 */

import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { getStructuredProjection } from '@/lib/structured-documents'
import type { DocumentWithRegions, EditableRegion } from '@/lib/types'

const REGIONS_PAGE_SIZE = 1000

/** Page through `editable_regions` (Supabase caps a single query at 1000 rows). */
async function fetchAllRegionRows(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
): Promise<EditableRegion[]> {
  const all: EditableRegion[] = []
  let from = 0
  while (true) {
    const { data, error } = await admin
      .from('editable_regions')
      .select('*')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as EditableRegion[]))
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }
  return all
}

/**
 * Read a document and all of its regions straight from the database.
 *
 * The editor (`/documents/<id>`) must use this rather than
 * `getDocumentCached`: the viewer seeds its state from this snapshot once on
 * mount and never re-seeds it, so a stale snapshot hides every edit made
 * since the cache entry was written for the whole session, while Present and
 * PDF (which read the database directly) show them.
 */
export async function loadDocumentSnapshot(
  id: string,
): Promise<DocumentWithRegions | null> {
  const admin = createAdminClient()
  const { data: document, error: docError } = await admin
    .from('documents')
    .select('*')
    .eq('id', id)
    .single()
  if (docError || !document) return null

  let regions: EditableRegion[] = []
  let structuredProjection = null
  if (document.editor_engine === 'structured') {
    structuredProjection = await getStructuredProjection(id, admin)
  } else {
    try {
      regions = await fetchAllRegionRows(admin, id)
    } catch (regionsError) {
      console.error('[v0] loadDocumentSnapshot regions error:', regionsError)
    }
  }
  return {
    ...document,
    regions,
    structured_projection: structuredProjection,
  } as DocumentWithRegions
}

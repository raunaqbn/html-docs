/**
 * Uncached document snapshot loader.
 *
 * This is a plain server module (not a `use server` action). It reads with
 * the Supabase admin client and performs NO per-user auth check; callers
 * (the editor page, `getDocumentCached`) apply their own visibility checks
 * before rendering anything it returns.
 */

import 'server-only'
import { fetchAllRegions } from '@/lib/region-rows'

import { createAdminClient } from '@/lib/supabase/admin'
import { getStructuredProjection } from '@/lib/structured-documents'
import type { DocumentWithRegions, EditableRegion } from '@/lib/types'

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
      regions = await fetchAllRegions<EditableRegion>(admin, id, '*')
    } catch (regionsError) {
      throw new Error('Failed to load document regions.', { cause: regionsError })
    }
  }
  // Neither archived input nor full-text indexes are editor props. Large
  // imports otherwise duplicate the entire HTML in RSC and Next's data cache.
  delete document.source_artifact_html
  delete document.title_tsv
  return {
    ...document,
    regions,
    structured_projection: structuredProjection,
  } as DocumentWithRegions
}

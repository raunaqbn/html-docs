/**
 * Agent-facing block operations.
 *
 * This is a plain server module (not a `use server` action). API routes
 * authorize callers before passing their admin client here. Structural
 * changes run through the same shared mutation engine as the web and desktop
 * editors, which keeps shell HTML and editable_regions in sync.
 */

import * as cheerio from 'cheerio'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  applyStructuralOp,
  type MutationEffects,
  type MutationResult,
  type StructuralOp,
} from '@html-docs/editor/mutations'
import {
  applyRegionBlockStyle,
  RegionBlockStyleError,
} from '@html-docs/editor/regions/block-style'
import type { RegionSetBlockStyle } from '@html-docs/editor/regions/types'
import {
  fetchAllRegionsAdmin,
  updateRegionContentAdmin,
} from '@/lib/document-api-ops'
import { bustDocumentCache } from '@/lib/document-cache'
import { reconcileRegionYjsOrDowngrade } from '@/lib/region-yjs'
import {
  describeDocumentBlocks,
  inferBlockType,
  type ApiBlock,
  type ApiBlockType,
} from '@/lib/block-api-shape'

type AdminClient = ReturnType<typeof createAdminClient>

export async function listDocumentBlocksAdmin(
  admin: AdminClient,
  documentId: string,
): Promise<{ blocks: ApiBlock[]; updated_at: string | null } | null> {
  const { data: document, error } = await admin
    .from('documents')
    .select('html_content, updated_at')
    .eq('id', documentId)
    .maybeSingle()
  if (error) throw error
  if (!document) return null

  const rows = await fetchAllRegionsAdmin(admin, documentId)
  const regions = Object.fromEntries(
    rows.map((row) => [row.region_key, row.content]),
  )
  return {
    blocks: describeDocumentBlocks(document.html_content, regions),
    updated_at: document.updated_at ?? null,
  }
}

/**
 * Persist a mutation-engine result and finish by touching documents.updated_at.
 * That final document UPDATE is the structural realtime signal consumed by
 * active web editors after all region row effects have landed.
 */
export async function applyBlockMutationAdmin(
  admin: AdminClient,
  documentId: string,
  op: StructuralOp,
): Promise<MutationResult> {
  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .maybeSingle()
  if (documentError) throw documentError
  if (!document) return { ok: false, error: 'Document not found' }

  const result = applyStructuralOp(document.html_content, op)
  if (!result.ok) return result

  await persistBlockMutationEffects(
    admin,
    documentId,
    document.html_content,
    result,
  )
  await reconcileRegionYjsOrDowngrade(
    admin,
    documentId,
    'agent block mutation',
  )
  await bustDocumentCache(documentId)
  return result
}

/** Persist the exact same bounded wrapper styles as the human region toolbar. */
export async function applyRegionBlockStyleAdmin(
  admin: AdminClient,
  documentId: string,
  command: RegionSetBlockStyle,
): Promise<MutationResult> {
  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .maybeSingle()
  if (documentError) throw documentError
  if (!document) return { ok: false, error: 'Document not found' }

  let newHtml: string
  try {
    newHtml = applyRegionBlockStyle(document.html_content, command)
  } catch (error) {
    if (error instanceof RegionBlockStyleError) {
      return { ok: false, error: error.message }
    }
    throw error
  }
  const effects: MutationEffects = {
    ok: true,
    newHtml,
    shellChanged: newHtml !== document.html_content,
    updateRegions: {},
    insertRegions: {},
    deleteRegionKeys: [],
  }
  await persistBlockMutationEffects(
    admin,
    documentId,
    document.html_content,
    effects,
  )
  await bustDocumentCache(documentId)
  return effects
}

export async function persistBlockMutationEffects(
  admin: AdminClient,
  documentId: string,
  expectedHtml: string,
  effects: MutationEffects,
): Promise<void> {
  const now = new Date().toISOString()

  const { data: applied, error: rpcError } = await admin.rpc(
    'apply_region_mutation',
    {
      p_document_id: documentId,
      p_expected_html: expectedHtml,
      p_new_html: effects.newHtml,
      p_update_regions: effects.updateRegions,
      p_insert_regions: effects.insertRegions,
      p_delete_region_keys: effects.deleteRegionKeys,
    },
  )
  if (!rpcError) {
    if (applied !== true) {
      throw new Error(
        'Document changed in another session. Fetch the latest blocks and retry.',
      )
    }
    return
  }
  const rpcUnavailable =
    rpcError.code === 'PGRST202' ||
    /apply_region_mutation/i.test(rpcError.message || '') &&
      /schema cache|could not find|does not exist/i.test(
        rpcError.message || '',
      )
  if (!rpcUnavailable) throw rpcError
  console.warn(
    '[block-api-ops] atomic mutation RPC unavailable; using compatibility writes',
  )

  for (const [regionKey, content] of Object.entries(effects.updateRegions)) {
    const { error } = await admin
      .from('editable_regions')
      .update({ content, updated_at: now })
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
    if (error) throw error
  }

  if (effects.shellChanged) {
    const { error } = await admin
      .from('documents')
      .update({ html_content: effects.newHtml })
      .eq('id', documentId)
    if (error) throw error
  }

  const inserts = Object.entries(effects.insertRegions).map(
    ([region_key, content]) => ({
      document_id: documentId,
      region_key,
      content,
    }),
  )
  if (inserts.length > 0) {
    const { error } = await admin.from('editable_regions').insert(inserts)
    if (error) throw error
  }

  if (effects.deleteRegionKeys.length > 0) {
    const { error } = await admin
      .from('editable_regions')
      .delete()
      .eq('document_id', documentId)
      .in('region_key', effects.deleteRegionKeys)
    if (error) throw error
  }

  // Always touch at the end: content-only mutations feed region realtime,
  // while structural mutations additionally use this as an "all effects are
  // committed" signal before peers refetch shell + rows.
  const { error: touchError } = await admin
    .from('documents')
    .update({ updated_at: now })
    .eq('id', documentId)
  if (touchError) throw touchError
}

/**
 * Edit one block's content. HTML/SVG blocks use the mutation engine's strict
 * sanitizer; ordinary regions retain the existing precise update behavior.
 */
export async function updateBlockContentAdmin(
  admin: AdminClient,
  documentId: string,
  regionKey: string,
  content: string,
): Promise<
  | { ok: true; content: string; type: ApiBlockType }
  | { ok: false; error: string }
> {
  const { data: document, error } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .maybeSingle()
  if (error) throw error
  if (!document) return { ok: false, error: 'Document not found' }

  const $ = cheerio.load(document.html_content, { xml: false })
  const element = $(`[data-editable-region="${regionKey}"]`).first()
  if (element.length === 0) return { ok: false, error: 'Block not found' }
  const type = inferBlockType(element, content)

  if (type === 'html') {
    const result = await applyBlockMutationAdmin(admin, documentId, {
      kind: 'updateHtmlBlock',
      regionKey,
      blockContent: content,
    })
    if (!result.ok) return result
    return {
      ok: true,
      content: result.newRegionContent ?? content,
      type,
    }
  }

  const updated = await updateRegionContentAdmin(
    admin,
    documentId,
    regionKey,
    content,
  )
  if (!updated.ok) return { ok: false, error: 'Block not found' }
  return { ok: true, content, type }
}

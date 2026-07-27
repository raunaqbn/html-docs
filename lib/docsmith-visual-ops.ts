import { randomUUID } from 'node:crypto'
import * as cheerio from 'cheerio'
import type { createAdminClient } from '@/lib/supabase/admin'
import { persistBlockMutationEffects } from '@/lib/block-api-ops'
import { bustDocumentCache } from '@/lib/document-cache'
import { reconcileRegionYjsOrDowngrade } from '@/lib/region-yjs'
import { renderDocsmithVisual } from '@/lib/docsmith-visuals'

type AdminClient = ReturnType<typeof createAdminClient>

/**
 * Insert a Docsmith visual as a normal rich region, not a locked raw-HTML
 * atom. That keeps its labels selectable, editable, and commentable in the
 * regular document editor while retaining the renderer-owned layout.
 */
export async function insertRegionVisualAdmin(options: {
  admin: AdminClient
  documentId: string
  anchorRegionKey: string
  spec: unknown
}) {
  const source = renderDocsmithVisual(options.spec)
  const { data: document, error } = await options.admin
    .from('documents')
    .select('html_content')
    .eq('id', options.documentId)
    .maybeSingle()
  if (error) throw error
  if (!document) return { ok: false as const, error: 'Document not found.' }

  const $ = cheerio.load(document.html_content, { xml: false })
  const anchor = $(
    `[data-editable-region="${options.anchorRegionKey}"]`,
  ).first()
  if (!anchor.length) {
    return { ok: false as const, error: 'Visual anchor was not found.' }
  }
  const regionKey = `region-${randomUUID().slice(0, 8)}`
  anchor.after(
    `<div data-editable-region="${regionKey}">{{${regionKey}}}</div>`,
  )
  const newHtml = $.html()
  await persistBlockMutationEffects(
    options.admin,
    options.documentId,
    document.html_content,
    {
      ok: true,
      newHtml,
      shellChanged: true,
      updateRegions: {},
      insertRegions: { [regionKey]: source },
      deleteRegionKeys: [],
      newRegionKey: regionKey,
      newRegionContent: source,
    },
  )
  await reconcileRegionYjsOrDowngrade(
    options.admin,
    options.documentId,
    'agent visual insertion',
  )
  await bustDocumentCache(options.documentId)
  return {
    ok: true as const,
    regionKey,
    newHtml,
    content: source,
  }
}

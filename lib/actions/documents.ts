'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { parseHtml, extractTitle, reconstructHtml } from '@/lib/html-parser'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import { isAdmin } from '@/lib/auth/admin'
import type { Document, EditableRegion, DocumentWithRegions } from '@/lib/types'
import { redirect } from 'next/navigation'
import * as cheerio from 'cheerio'
import { randomUUID } from 'crypto'

function newRegionKey(): string {
  return `region-${randomUUID().slice(0, 8)}`
}

// Supabase's PostgREST caps a single response at 1000 rows by default. Big
// documents (the Voice AI brain dump has ~1500 paragraphs) silently lose
// every region past that boundary, which then renders as raw `{{region-…}}`
// text because the substitution map has no entry for them. Page through the
// full set in 1000-row chunks instead.
const REGIONS_PAGE_SIZE = 1000

async function fetchAllRegions<T extends Pick<EditableRegion, 'region_key' | 'content'>>(
  client: { from: (t: string) => any },
  documentId: string,
  columns: string,
): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await client
      .from('editable_regions')
      .select(columns)
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as T[]))
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }
  return all
}

// Supabase will accept thousands of rows in one INSERT, but the request body
// has a hard limit (~1MB on the default plan) and individual region content
// can be a few KB. Batch in conservative chunks to stay safely under it.
const REGIONS_INSERT_BATCH = 500

async function insertRegionsBatched(
  client: { from: (t: string) => any },
  rows: Array<{ document_id: string; region_key: string; content: string }>,
) {
  for (let i = 0; i < rows.length; i += REGIONS_INSERT_BATCH) {
    const chunk = rows.slice(i, i + REGIONS_INSERT_BATCH)
    const { error } = await client.from('editable_regions').insert(chunk)
    if (error) throw error
  }
}

// Append a CSS declaration to an element's inline style attribute, merging
// with whatever's already there (so we don't blow away author styles).
function appendInlineStyle(el: cheerio.Cheerio<any>, decl: string) {
  const existing = (el.attr('style') ?? '').trim()
  const next = existing
    ? existing.endsWith(';')
      ? `${existing} ${decl}`
      : `${existing}; ${decl}`
    : decl
  el.attr('style', next)
}

/**
 * Remove `<mark class="comment-highlight">…</mark>` wrappers, preserving
 * inner content. Comment highlights are a UI-only annotation painted by
 * the editor at runtime — they should never be in the persisted region
 * content. They get there anyway because typing into a highlighted region
 * means the next innerHTML read includes the mark, which then gets saved.
 *
 * Strip on both save (so future writes are clean) and read (so existing
 * corrupted rows still serve cleanly through Export / Present).
 */
function stripCommentHighlights(html: string): string {
  return html.replace(
    /<mark\b[^>]*\bclass\s*=\s*["'][^"']*\bcomment-highlight\b[^"']*["'][^>]*>([\s\S]*?)<\/mark>/gi,
    '$1',
  )
}

/**
 * Import HTML and create a new document
 * If user is not logged in, redirects to editor without saving
 */
export async function importDocument(
  rawHtml: string,
  customTitle?: string,
  source?: 'url' | 'upload' | 'paste',
) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // Replace Tailwind CDN <script> with a precompiled <style> block before
    // parsing — shadow DOM is invisible to the CDN's runtime class scanner,
    // so without this the imported doc loses every Tailwind utility.
    const preparedHtml = await precompileTailwindForHtml(rawHtml)

    const { shellHtml, regions } = parseHtml(preparedHtml, {
      // Preserve inline <script> blocks for user-supplied HTML (paste/upload).
      // URL-fetched HTML comes from arbitrary third-party sites so we keep
      // inline scripts stripped there.
      allowInlineScripts: source === 'upload' || source === 'paste',
    })
    const title = customTitle || extractTitle(rawHtml)
    
    // Create the document (with or without owner)
    const { data: document, error: docError } = await supabase
      .from('documents')
      .insert({
        owner_id: user?.id || null,
        title,
        html_content: shellHtml,
        visibility: user ? 'private' : 'unlisted', // Anonymous docs are unlisted by default
      })
      .select()
      .single()
    
    if (docError) {
      console.error('[v0] Document insert error:', docError)
      throw docError
    }
    
    // Create editable regions
    const regionInserts = Object.entries(regions).map(([regionKey, content]) => ({
      document_id: document.id,
      region_key: regionKey,
      content,
    }))
    
    if (regionInserts.length > 0) {
      try {
        await insertRegionsBatched(supabase, regionInserts)
      } catch (regionsError) {
        console.error('[v0] Regions insert error:', regionsError)
      }
    }

    console.log(
      `[v0] importDocument → doc ${document.id}, ${regionInserts.length} regions, html ${shellHtml.length} bytes`,
    )

    return document
  } catch (error) {
    console.error('[v0] Import document error:', error)
    throw error
  }
}

/**
 * Create a blank, Notion-style document.
 *
 * Skips the import-pipeline (no precompile, no parseHtml) since the shell
 * we generate is already in canonical form. Inserts one empty <p> region
 * the user can immediately type into.
 *
 * is_blank=true is the renderer-routing signal — DocumentViewer uses it
 * to default-route blank docs into ShadowDomViewer (where BlockControls
 * live), while imported docs continue defaulting to IframeDocViewer.
 *
 * Auth: requires a signed-in user. Anonymous blank-doc creation is not
 * supported (the import-anonymous flow exists for that — paste HTML and
 * claim later).
 */
export async function createBlankDocument(
  customTitle?: string,
): Promise<Document> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    throw new Error('Must be signed in to create a blank document')
  }

  const regionKey = newRegionKey()
  // Wrap in <article data-blank-doc> so the viewer can detect blank-doc
  // shells visually (debug only — the authoritative signal is is_blank).
  // Single empty <p> region with the placeholder is what gets persisted;
  // when the user types, updateRegion() fills it in.
  const shellHtml =
    `<article data-blank-doc="true">` +
    `<p data-editable-region="${regionKey}">{{${regionKey}}}</p>` +
    `</article>`

  const title = customTitle?.trim() || 'Untitled'

  const { data: document, error: docError } = await supabase
    .from('documents')
    .insert({
      owner_id: user.id,
      title,
      html_content: shellHtml,
      visibility: 'private',
      is_blank: true,
    })
    .select()
    .single()

  if (docError || !document) {
    console.error('[v0] createBlankDocument insert error:', docError)
    throw docError ?? new Error('Failed to create blank document')
  }

  const { error: regionError } = await supabase
    .from('editable_regions')
    .insert({
      document_id: document.id,
      region_key: regionKey,
      content: '',
    })

  if (regionError) {
    // Best-effort cleanup so we don't leave a doc with no regions.
    await supabase.from('documents').delete().eq('id', document.id)
    console.error('[v0] createBlankDocument region error:', regionError)
    throw regionError
  }

  console.log(`[v0] createBlankDocument → doc ${document.id}`)
  return document as Document
}

/**
 * Get all documents for the current user. Admins (via ADMIN_USER_EMAILS /
 * ADMIN_USER_IDS env) see every document in the system, ordered the same
 * way, so they can support users without going through Supabase Studio.
 */
export async function getDocuments() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return []
  }

  if (isAdmin(user)) {
    // Use the service-role client so RLS doesn't filter — the env-var
    // allowlist is the authoritative gate for admin access.
    const admin = createAdminClient()
    const { data: documents, error } = await admin
      .from('documents')
      .select('*')
      .order('updated_at', { ascending: false })
    if (error) {
      console.error('[v0] Get documents (admin) error:', error)
      return []
    }
    return documents as Document[]
  }

  const { data: documents, error } = await supabase
    .from('documents')
    .select('*')
    .eq('owner_id', user.id)
    .order('updated_at', { ascending: false })

  if (error) {
    console.error('[v0] Get documents error:', error)
    return []
  }

  return documents as Document[]
}

// Cheap regex test for "did this doc ship the unprocessed Tailwind CDN
// script". The full TAILWIND_CDN_REGEX in lib/tailwind-compile.ts is
// authoritative — keep this aligned with it.
const TAILWIND_CDN_PROBE = /<script\b[^>]*\bsrc\s*=\s*["'][^"']*tailwindcss[^"']*["']/i

/**
 * Get a single document with its regions.
 *
 * Includes a lazy migration: docs imported before the precompile fix
 * (commit ac161f4) still have the raw `<script src="cdn.tailwindcss.com">`
 * tag baked into `html_content`. That script can't generate styles for
 * elements inside our shadow root (it scans `document` and injects into
 * the light-DOM `<head>`), so the doc renders unstyled. Detect the script
 * here, run the precompile, persist back, and serve the fixed HTML.
 *
 * Migration is one-shot per doc — subsequent reads see no CDN tag and skip
 * the work. Failures are swallowed so a broken precompile doesn't 500 the
 * read path; the user just gets the same broken-looking doc as before.
 */
export async function getDocument(id: string): Promise<DocumentWithRegions | null> {
  const supabase = await createClient()

  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', id)
    .single()

  if (docError || !document) {
    console.error('[v0] Get document error:', docError)
    return null
  }

  if (
    typeof document.html_content === 'string' &&
    TAILWIND_CDN_PROBE.test(document.html_content)
  ) {
    try {
      const migrated = await precompileTailwindForHtml(document.html_content)
      if (migrated !== document.html_content) {
        // Persist via admin client so RLS / anonymous-doc edge cases don't
        // block the migration. Best-effort; if the write fails we still
        // serve the migrated HTML for this read.
        const admin = createAdminClient()
        const { error: writeError } = await admin
          .from('documents')
          .update({ html_content: migrated })
          .eq('id', id)
        if (writeError) {
          console.error('[v0] tailwind auto-migration persist failed:', writeError)
        } else {
          console.log(`[v0] auto-migrated tailwind for doc ${id}`)
        }
        document.html_content = migrated
      }
    } catch (e) {
      console.error('[v0] tailwind auto-migration failed:', e)
    }
  }

  let regions: EditableRegion[] = []
  try {
    regions = await fetchAllRegions<EditableRegion>(supabase, id, '*')
  } catch (regionsError) {
    console.error('[v0] Get regions error:', regionsError)
  }

  console.log(
    `[v0] getDocument(${id}) → ${regions.length} regions, html ${
      (document.html_content as string | null)?.length ?? 0
    } bytes`,
  )

  return {
    ...document,
    regions,
  } as DocumentWithRegions
}

/**
 * Update a region's content
 */
export async function updateRegion(documentId: string, regionKey: string, content: string) {
  const supabase = await createClient()

  // Strip comment-highlight marks before persisting — those are UI-only
  // annotations from the editor and shouldn't end up in the saved HTML.
  const cleanContent = stripCommentHighlights(content)

  const { error } = await supabase
    .from('editable_regions')
    .update({ content: cleanContent, updated_at: new Date().toISOString() })
    .eq('document_id', documentId)
    .eq('region_key', regionKey)
  
  if (error) {
    console.error('[v0] Update region error:', error)
    throw error
  }
  
  // Update document's updated_at
  await supabase
    .from('documents')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', documentId)
  
  return true
}

/**
 * Update document title
 */
export async function updateDocumentTitle(id: string, title: string) {
  const supabase = await createClient()
  
  const { error } = await supabase
    .from('documents')
    .update({ title, updated_at: new Date().toISOString() })
    .eq('id', id)
  
  if (error) {
    console.error('[v0] Update title error:', error)
    throw error
  }
  
  return true
}

/**
 * Delete a document. Owner-only by default; admins can delete any doc.
 */
export async function deleteDocument(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Must be logged in to delete documents')
  }

  if (isAdmin(user)) {
    const admin = createAdminClient()
    const { error } = await admin.from('documents').delete().eq('id', id)
    if (error) {
      console.error('[v0] Delete document (admin) error:', error)
      throw error
    }
    return true
  }

  const { error } = await supabase
    .from('documents')
    .delete()
    .eq('id', id)
    .eq('owner_id', user.id)

  if (error) {
    console.error('[v0] Delete document error:', error)
    throw error
  }

  return true
}

/**
 * Get rendered HTML for a document. Admins go through the service-role
 * client so download / present work for any doc regardless of owner.
 */
export async function getRenderedHtml(documentId: string): Promise<string> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  const client = isAdmin(user) ? createAdminClient() : userClient

  const { data: document, error: docError } = await client
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .single()

  if (docError || !document) {
    return ''
  }

  let regions: Array<Pick<EditableRegion, 'region_key' | 'content'>> = []
  try {
    regions = await fetchAllRegions(client, documentId, 'region_key, content')
  } catch (regionsError) {
    console.error('[v0] getRenderedHtml regions error:', regionsError)
    return document.html_content
  }

  const regionMap = regions.reduce((acc, r) => {
    // Strip on read too — older rows may already have comment-highlight
    // marks baked in from before the save-time strip was added.
    acc[r.region_key] = stripCommentHighlights(r.content)
    return acc
  }, {} as Record<string, string>)

  return reconstructHtml(document.html_content, regionMap)
}

/**
 * Update document visibility. Owner-only by default; admins can change any
 * doc's visibility.
 */
export async function updateDocumentVisibility(documentId: string, visibility: 'private' | 'unlisted' | 'public') {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    throw new Error('Must be logged in to change visibility')
  }

  if (isAdmin(user)) {
    const admin = createAdminClient()
    const { error } = await admin
      .from('documents')
      .update({ visibility, updated_at: new Date().toISOString() })
      .eq('id', documentId)
    if (error) {
      console.error('[v0] Update visibility (admin) error:', error)
      throw error
    }
    return true
  }

  const { error } = await supabase
    .from('documents')
    .update({ visibility, updated_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('owner_id', user.id)

  if (error) {
    console.error('[v0] Update visibility error:', error)
    throw error
  }

  return true
}

/**
 * Re-detect editable regions in an existing document.
 * Reconstructs the full HTML, runs it through the latest parser, and replaces
 * the document's regions. Existing edits are preserved by mapping content
 * from old regions to new ones where keys match.
 */
export async function redetectRegions(documentId: string) {
  const supabase = await createClient()
  
  // Fetch current document and its regions
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('*')
    .eq('id', documentId)
    .single()
  
  if (docError || !document) {
    throw new Error('Document not found')
  }
  
  let oldRegions: EditableRegion[] = []
  try {
    oldRegions = await fetchAllRegions<EditableRegion>(supabase, documentId, '*')
  } catch (e) {
    console.error('[v0] redetectRegions fetch error:', e)
  }

  // Reconstruct full HTML from current shell + region content
  const oldRegionMap = oldRegions.reduce((acc, r) => {
    acc[r.region_key] = r.content
    return acc
  }, {} as Record<string, string>)
  
  const fullHtml = reconstructHtml(document.html_content, oldRegionMap)

  // Run the Tailwind precompile in case the doc was imported before the
  // precompile-resolution fix (commit ac161f4). Without this, hitting
  // "redetect regions" on an old broken doc rebuilds the shell but leaves
  // the unprocessed CDN script intact, so the doc still renders unstyled.
  // No-op if the script's already been replaced.
  const preparedHtml = await precompileTailwindForHtml(fullHtml)

  // Re-parse with latest parser. Preserve inline scripts — the document
  // already lives in our database, so we trust its existing content
  // (same posture as paste/upload import). Without this, redetecting
  // regions on a JS-driven SPA permanently strips its inline scripts.
  const { shellHtml, regions: newRegions } = parseHtml(preparedHtml, { allowInlineScripts: true })
  
  // Update document's html_content to new shell
  const { error: updateError } = await supabase
    .from('documents')
    .update({ 
      html_content: shellHtml,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  
  if (updateError) {
    console.error('[v0] Update document HTML error:', updateError)
    throw updateError
  }
  
  // Delete old regions and insert new ones
  await supabase
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  
  const regionInserts = Object.entries(newRegions).map(([regionKey, content]) => ({
    document_id: documentId,
    region_key: regionKey,
    content,
  }))
  
  if (regionInserts.length > 0) {
    try {
      await insertRegionsBatched(supabase, regionInserts)
    } catch (insertError) {
      console.error('[v0] Insert new regions error:', insertError)
      throw insertError
    }
  }

  return {
    regionCount: regionInserts.length,
    previousCount: oldRegions.length,
  }
}

/**
 * Claim an anonymous document (transfer ownership). Idempotent: if the
 * caller already owns it, or someone else does, this is a silent no-op so
 * page reloads with `?claim=true` don't 500.
 */
export async function claimDocument(documentId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) return false

  const { data: doc } = await supabase
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .single()

  // Already owned (by anyone) — nothing to do.
  if (doc?.owner_id) return doc.owner_id === user.id

  const { error } = await supabase
    .from('documents')
    .update({
      owner_id: user.id,
      visibility: 'private',
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
    .is('owner_id', null)

  if (error) {
    console.error('[v0] Claim document error:', error)
    return false
  }

  return true
}

// ─────────────────────────────────────────────────────────────────────────────
// Region structure mutations (right-click menu actions)
// ─────────────────────────────────────────────────────────────────────────────
//
// All three helpers below mutate the document's shell HTML (the one stored in
// `documents.html_content`) using cheerio, then keep `editable_regions` in
// sync. They return the new region's key (or null) so the caller can refresh
// the page or focus the new region.

export type RegionMutationResult =
  | {
      ok: true
      // The full new html_content after the mutation. Returned so the
      // client can `setDocument({ html_content: newHtml, regions: ... })`
      // directly instead of waiting for a router.refresh + RSC roundtrip.
      newHtml: string
      // For duplicate / insert: the region key that was just created and,
      // for duplicate, the content carried over from the source region.
      newRegionKey?: string
      newRegionContent?: string
    }
  | { ok: false; error: string }

/**
 * Load the document shell via the service-role admin client AND verify
 * that the caller (from the user-session client) actually owns the doc.
 *
 * Why admin: the structural mutations below need to UPDATE documents and
 * INSERT into editable_regions, and the project's RLS policies don't
 * uniformly grant those to owners (typing works because UPDATE on
 * editable_regions is allowed, but duplicate/insert weren't going through).
 * Doing the writes through the admin client bypasses RLS; the explicit
 * owner check below is what keeps it safe.
 */
async function loadShellAsOwner(documentId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) {
    return { ok: false as const, error: 'Sign in to edit this document' }
  }

  const admin = createAdminClient()
  const { data: doc, error } = await admin
    .from('documents')
    .select('id, owner_id, html_content')
    .eq('id', documentId)
    .single()
  if (error || !doc) {
    return { ok: false as const, error: 'Document not found' }
  }

  // Four valid cases:
  //   • doc owner === caller — straightforward edit access
  //   • doc has no owner — created anonymously, anyone signed in can claim
  //     by editing (matches the `claimDocument` flow elsewhere)
  //   • caller is in the admin allowlist — can edit anyone's doc
  //   • otherwise — refuse
  if (doc.owner_id !== null && doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false as const, error: 'You do not have edit access to this document' }
  }

  // Auto-claim ownerless docs on first structural mutation so they show up
  // in the caller's library going forward. Best-effort; ignore failure.
  if (doc.owner_id === null) {
    await admin
      .from('documents')
      .update({ owner_id: user.id })
      .eq('id', documentId)
      .is('owner_id', null)
  }

  return {
    ok: true as const,
    admin,
    html: doc.html_content as string,
  }
}

async function saveShellAdmin(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  html: string,
) {
  const { error } = await admin
    .from('documents')
    .update({ html_content: html, updated_at: new Date().toISOString() })
    .eq('id', documentId)
  if (error) throw error
}

/**
 * Insert a copy of an existing region directly after the original. The new
 * region gets a fresh key but starts with the same content.
 */
export async function duplicateRegion(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const $ = cheerio.load(html, { xml: false })
    const original = $(`[data-editable-region="${regionKey}"]`).first()
    if (original.length === 0) {
      return { ok: false, error: 'Region not found in document' }
    }

    // Pull the source content from `editable_regions` rather than the shell
    // (the shell only holds the {{placeholder}}). Fall back to empty.
    const { data: srcRow } = await admin
      .from('editable_regions')
      .select('content')
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
      .single()
    const sourceContent: string = srcRow?.content ?? ''

    const newKey = newRegionKey()
    // Clone the same tag/attributes so styling is preserved. Strip
    // data-editable-region and replace it with the new key, and replace
    // inner placeholder with new placeholder.
    const clone = original.clone()
    clone.attr('data-editable-region', newKey)
    clone.html(`{{${newKey}}}`)
    // Add a small top margin so the duplicate doesn't crowd against the
    // original or whatever lives below it. Most doc-style content already
    // has paragraph spacing, but cloning between styled containers
    // sometimes ends up with no breathing room because the original was
    // relying on `:not(:last-child)` or sibling-selector spacing.
    appendInlineStyle(clone, 'margin-top: 1em')
    original.after(clone)

    const newHtml = $.html()
    await saveShellAdmin(admin, documentId, newHtml)

    const { error: insertError } = await admin
      .from('editable_regions')
      .insert({
        document_id: documentId,
        region_key: newKey,
        content: sourceContent,
      })
    if (insertError) throw insertError

    return {
      ok: true,
      newHtml,
      newRegionKey: newKey,
      newRegionContent: sourceContent,
    }
  } catch (error) {
    console.error('[v0] duplicateRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Duplicate failed' }
  }
}

/**
 * Insert an empty <p> region directly after the given region. Default tag
 * is <p> because that's the most common "add a paragraph" need; callers can
 * later promote it to a heading via the toolbar.
 */
export async function insertEmptyRegion(
  documentId: string,
  afterRegionKey: string,
  tagName: 'p' | 'h2' | 'h3' = 'p',
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const $ = cheerio.load(html, { xml: false })
    const anchor = $(`[data-editable-region="${afterRegionKey}"]`).first()
    if (anchor.length === 0) {
      return { ok: false, error: 'Anchor region not found' }
    }

    const newKey = newRegionKey()
    const newEl = $(
      `<${tagName} data-editable-region="${newKey}" style="margin-top: 1em">{{${newKey}}}</${tagName}>`,
    )
    anchor.after(newEl)

    const newHtml = $.html()
    await saveShellAdmin(admin, documentId, newHtml)

    const { error: insertError } = await admin
      .from('editable_regions')
      .insert({
        document_id: documentId,
        region_key: newKey,
        content: '',
      })
    if (insertError) throw insertError

    return {
      ok: true,
      newHtml,
      newRegionKey: newKey,
      newRegionContent: '',
    }
  } catch (error) {
    console.error('[v0] insertEmptyRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Insert failed' }
  }
}

/**
 * Remove a region from the document — drops the element from the shell and
 * the row from `editable_regions`. Comments on the region are left in the
 * DB (orphaned but harmless) so they can be recovered if needed.
 */
export async function deleteRegion(
  documentId: string,
  regionKey: string,
): Promise<RegionMutationResult> {
  try {
    const loaded = await loadShellAsOwner(documentId)
    if (!loaded.ok) return loaded
    const { admin, html } = loaded

    const $ = cheerio.load(html, { xml: false })
    const target = $(`[data-editable-region="${regionKey}"]`).first()
    if (target.length === 0) {
      return { ok: false, error: 'Region not found' }
    }
    target.remove()

    const newHtml = $.html()
    await saveShellAdmin(admin, documentId, newHtml)

    const { error: deleteError } = await admin
      .from('editable_regions')
      .delete()
      .eq('document_id', documentId)
      .eq('region_key', regionKey)
    if (deleteError) throw deleteError

    return { ok: true, newHtml }
  } catch (error) {
    console.error('[v0] deleteRegion error:', error)
    return { ok: false, error: (error as Error).message ?? 'Delete failed' }
  }
}

/**
 * Site operations — the shared core behind both the session-authenticated
 * server actions (lib/actions/sites.ts) and the agent-key API routes
 * (app/api/v1/sites/*). A plain module, NOT 'use server': every function
 * takes the admin client and runs only after the caller has authenticated
 * the user — the same posture as lib/document-api-ops.ts.
 */

import { revalidatePath } from 'next/cache'
import type { createAdminClient } from '@/lib/supabase/admin'
import { getFolderChain } from '@/lib/access/folder-access'
import type { SitePageNav } from '@/lib/site-chrome'

type AdminClient = ReturnType<typeof createAdminClient>

export interface Site {
  id: string
  folder_id: string
  owner_id: string
  slug: string
  name: string
  access: 'public' | 'private'
  index_document_id: string | null
  theme: {
    accent?: string
    logo_url?: string
    footer_text?: string
    chrome?: 'full' | 'none'
  }
  published_at: string | null
  created_at: string
  updated_at: string
}

export interface SitePage {
  id: string
  title: string
  page_slug: string | null
  page_position: number
  folder_id: string | null
  published_at: string | null
}

// ── Slug helpers (mirrors lib/actions/publish.ts rules; kept in sync) ──

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/

export function slugifyTitle(title: string): string {
  const stripped = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  if (stripped.length < 3 || !SLUG_REGEX.test(stripped)) return 'untitled'
  return stripped
}

export function isValidPageSlug(slug: string): boolean {
  return slug.length >= 1 && slug.length <= 60 && SLUG_REGEX.test(slug)
}

// ── Reads ────────────────────────────────────────────────────────────

export async function getSiteBySlugOps(
  admin: AdminClient,
  slug: string,
): Promise<Site | null> {
  const { data } = await admin.from('sites').select('*').eq('slug', slug).maybeSingle()
  return (data as Site) ?? null
}

export async function getSiteForFolderOps(
  admin: AdminClient,
  folderId: string,
): Promise<Site | null> {
  const { data } = await admin
    .from('sites')
    .select('*')
    .eq('folder_id', folderId)
    .maybeSingle()
  return (data as Site) ?? null
}

/** Nearest ancestor site containing a folder (walking up the chain). */
export async function getContainingSiteOps(
  admin: AdminClient,
  folderId: string | null,
): Promise<Site | null> {
  if (!folderId) return null
  const chain = await getFolderChain(admin, folderId)
  if (chain.length === 0) return null
  const { data } = await admin
    .from('sites')
    .select('*')
    .in('folder_id', chain.map((f) => f.id))
  if (!data || data.length === 0) return null
  for (const f of chain) {
    const hit = (data as Site[]).find((s) => s.folder_id === f.id)
    if (hit) return hit
  }
  return (data as Site[])[0]
}

/** All folder ids in a site's subtree (root + descendants), bounded. */
export async function collectSiteFolderIds(
  admin: AdminClient,
  rootFolderId: string,
): Promise<string[]> {
  const ids: string[] = [rootFolderId]
  let frontier = [rootFolderId]
  for (let i = 0; i < 25 && frontier.length > 0; i++) {
    const { data } = await admin
      .from('folders')
      .select('id')
      .in('parent_folder_id', frontier)
    const next = (data ?? [])
      .map((r: { id: string }) => r.id)
      .filter((id) => !ids.includes(id))
    if (next.length === 0) break
    ids.push(...next)
    frontier = next
  }
  return ids
}

export async function getSitePagesOps(
  admin: AdminClient,
  siteId: string,
): Promise<SitePage[]> {
  const { data } = await admin
    .from('documents')
    .select('id, title, page_slug, page_position, folder_id, published_at')
    .eq('site_id', siteId)
    .is('parent_document_id', null)
    .order('page_position', { ascending: true })
  return (data as SitePage[]) ?? []
}

/**
 * Page tree for nav: published pages with their section (title of the
 * subtree folder directly under the site root; '' for root pages).
 */
export async function getSitePageNavOps(
  admin: AdminClient,
  site: Site,
): Promise<SitePageNav[]> {
  const [{ data: docs }, folderIds] = await Promise.all([
    admin
      .from('documents')
      .select('id, title, page_slug, page_position, folder_id')
      .eq('site_id', site.id)
      .not('page_slug', 'is', null)
      .is('parent_document_id', null)
      .order('page_position', { ascending: true }),
    collectSiteFolderIds(admin, site.folder_id),
  ])
  if (!docs || docs.length === 0) return []

  const { data: folders } = await admin
    .from('folders')
    .select('id, title, parent_folder_id')
    .in('id', folderIds)
  const folderById = new Map(
    (folders ?? []).map(
      (f: { id: string; title: string; parent_folder_id: string | null }) => [f.id, f],
    ),
  )

  const sectionOf = (folderId: string | null): string => {
    if (!folderId || folderId === site.folder_id) return ''
    let current = folderById.get(folderId)
    let last: { title: string } | undefined
    for (let i = 0; current && i < 25; i++) {
      if (current.id === site.folder_id) return last?.title ?? ''
      last = current
      current = current.parent_folder_id
        ? folderById.get(current.parent_folder_id)
        : undefined
    }
    return last?.title ?? ''
  }

  return (
    docs as Array<{
      id: string
      title: string | null
      page_slug: string
      page_position: number
      folder_id: string | null
    }>
  ).map((d) => ({
    title: d.title || 'Untitled',
    pageSlug: d.page_slug,
    position: d.page_position,
    section: sectionOf(d.folder_id),
  }))
}

// ── Page adoption + membership maintenance ───────────────────────────

/**
 * Stamp site_id (and initial page_slug/page_position) onto every doc in
 * the site's folder subtree. Idempotent. Tab children excluded — a
 * multi-tab doc is one page.
 */
export async function adoptSiteDocuments(admin: AdminClient, site: Site): Promise<void> {
  const folderIds = await collectSiteFolderIds(admin, site.folder_id)
  const { data: docs } = await admin
    .from('documents')
    .select('id, title, page_slug, page_position, site_id')
    .in('folder_id', folderIds)
    .is('parent_document_id', null)
    .order('updated_at', { ascending: true })
  if (!docs || docs.length === 0) return

  const taken = new Set<string>(
    docs
      .map((d: { page_slug: string | null }) => d.page_slug)
      .filter(Boolean) as string[],
  )
  let position = 0
  for (const doc of docs as Array<{
    id: string
    title: string | null
    page_slug: string | null
    page_position: number
    site_id: string | null
  }>) {
    position += 10
    const update: Record<string, unknown> = {}
    if (doc.site_id !== site.id) update.site_id = site.id
    if (!doc.page_slug) {
      const base = slugifyTitle(doc.title || 'untitled')
      let candidate = base
      let n = 2
      while (taken.has(candidate)) candidate = `${base}-${n++}`
      taken.add(candidate)
      update.page_slug = candidate
      update.page_position = position
    }
    if (Object.keys(update).length > 0) {
      await admin.from('documents').update(update).eq('id', doc.id)
    }
  }
}

/**
 * Recompute a doc's denormalized site membership from its folder chain
 * (assigning a unique page slug on the way in, clearing page metadata on
 * the way out). Called from the folder move paths.
 */
export async function syncDocumentSiteMembershipOps(
  admin: AdminClient,
  documentId: string,
): Promise<void> {
  const { data: doc } = await admin
    .from('documents')
    .select('id, title, folder_id, site_id, page_slug, parent_document_id')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc || doc.parent_document_id) return

  const site = doc.folder_id
    ? await getContainingSiteOps(admin, doc.folder_id)
    : null
  const targetSiteId = site?.id ?? null
  if (doc.site_id === targetSiteId) return

  if (!targetSiteId) {
    await admin
      .from('documents')
      .update({ site_id: null, page_slug: null })
      .eq('id', documentId)
    return
  }

  const base = slugifyTitle(doc.title || 'untitled')
  let candidate = base
  for (let n = 2; n < 100; n++) {
    const { data: clash } = await admin
      .from('documents')
      .select('id')
      .eq('site_id', targetSiteId)
      .eq('page_slug', candidate)
      .maybeSingle()
    if (!clash) break
    candidate = `${base}-${n}`
  }
  const { data: last } = await admin
    .from('documents')
    .select('page_position')
    .eq('site_id', targetSiteId)
    .order('page_position', { ascending: false })
    .limit(1)
    .maybeSingle()
  await admin
    .from('documents')
    .update({
      site_id: targetSiteId,
      page_slug: candidate,
      page_position: ((last?.page_position as number) ?? 0) + 10,
    })
    .eq('id', documentId)
}

// ── Publish core (caller has already verified user identity) ─────────

export type SiteOpResult = { ok: true; site: Site } | { ok: false; error: string }

export async function publishSiteAsUser(
  admin: AdminClient,
  userId: string,
  folderId: string,
  slug: string,
  options?: { name?: string; access?: 'public' | 'private' },
): Promise<SiteOpResult> {
  const normalized = slug.trim().toLowerCase()
  if (normalized.length < 3 || normalized.length > 60 || !SLUG_REGEX.test(normalized)) {
    return {
      ok: false,
      error:
        'Slug must be 3-60 chars of lowercase letters, digits, and hyphens, starting and ending with a letter or digit.',
    }
  }

  const { data: folder } = await admin
    .from('folders')
    .select('id, owner_id, title')
    .eq('id', folderId)
    .maybeSingle()
  if (!folder) return { ok: false, error: 'Folder not found.' }
  if (folder.owner_id !== userId) {
    return { ok: false, error: 'You do not own this folder.' }
  }

  const existing = await getSiteForFolderOps(admin, folderId)

  // Slug must be free across BOTH namespaces; the DB cross-check
  // triggers are the concurrent backstop.
  if (!existing || existing.slug !== normalized) {
    const [{ data: docHit }, { data: siteHit }] = await Promise.all([
      admin.from('documents').select('id').eq('published_slug', normalized).maybeSingle(),
      admin.from('sites').select('id').eq('slug', normalized).maybeSingle(),
    ])
    if (docHit || (siteHit && siteHit.id !== existing?.id)) {
      return { ok: false, error: 'That slug is already taken. Try another.' }
    }
  }

  const now = new Date().toISOString()
  const payload = {
    folder_id: folderId,
    owner_id: folder.owner_id,
    slug: normalized,
    name: options?.name ?? folder.title ?? 'Untitled site',
    access: options?.access ?? existing?.access ?? 'public',
    published_at: now,
    updated_at: now,
  }

  let site: Site
  if (existing) {
    const { data, error } = await admin
      .from('sites')
      .update(payload)
      .eq('id', existing.id)
      .select('*')
      .single()
    if (error || !data) {
      if ((error as { code?: string } | null)?.code === '23505') {
        return { ok: false, error: 'That slug is already taken. Try another.' }
      }
      console.error('[site-ops] publish update error:', error)
      return { ok: false, error: 'Failed to publish site. Try again.' }
    }
    site = data as Site
  } else {
    const { data, error } = await admin.from('sites').insert(payload).select('*').single()
    if (error || !data) {
      if ((error as { code?: string } | null)?.code === '23505') {
        return { ok: false, error: 'That slug is already taken. Try another.' }
      }
      console.error('[site-ops] publish insert error:', error)
      return { ok: false, error: 'Failed to publish site. Try again.' }
    }
    site = data as Site
  }

  await adoptSiteDocuments(admin, site)

  if (!site.index_document_id) {
    const pages = await getSitePagesOps(admin, site.id)
    const first = pages.find((p) => p.page_slug)
    if (first) {
      await admin.from('sites').update({ index_document_id: first.id }).eq('id', site.id)
      site.index_document_id = first.id
    }
  }

  revalidatePath(`/site/${site.slug}`)
  revalidatePath('/sitemap.xml')
  return { ok: true, site }
}

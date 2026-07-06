'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { validateSlug } from '@/lib/actions/publish'
import {
  adoptSiteDocuments,
  getSiteForFolderOps,
  getSitePagesOps,
  publishSiteAsUser,
  type Site,
  type SitePage,
  type SiteOpResult,
} from '@/lib/site-ops'

/**
 * Sites — session-authenticated server actions for the dashboard UI.
 * The shared core lives in lib/site-ops.ts (also used by the agent-key
 * API routes under app/api/v1/sites/).
 *
 * NOTE: a 'use server' module may only export async functions. Do NOT
 * re-export types here — importers should pull Site/SitePage straight from
 * lib/site-ops. Re-exporting them made a client importer resolve `Site` to
 * an undefined runtime binding (ReferenceError: Site is not defined).
 */

type AdminClient = ReturnType<typeof createAdminClient>

async function requireUser() {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  return user
}

async function loadSiteWithOwnerGate(
  admin: AdminClient,
  siteId: string,
  userId: string,
  userIsAdmin: boolean,
): Promise<Site | null> {
  const { data } = await admin.from('sites').select('*').eq('id', siteId).maybeSingle()
  if (!data) return null
  const site = data as Site
  if (site.owner_id !== userId && !userIsAdmin) return null
  return site
}

// ── Reads (dashboard) ────────────────────────────────────────────────

export async function getSiteForFolder(folderId: string): Promise<Site | null> {
  return getSiteForFolderOps(createAdminClient(), folderId)
}

export async function getSitePages(siteId: string): Promise<SitePage[]> {
  return getSitePagesOps(createAdminClient(), siteId)
}

// ── Mutations ────────────────────────────────────────────────────────

export type SiteResult = SiteOpResult

export async function publishSite(
  folderId: string,
  rawSlug: string,
  options?: { name?: string; access?: 'public' | 'private' },
): Promise<SiteResult> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in to publish a site.' }

  const admin = createAdminClient()
  // Admin allowlist may publish folders they don't own — pass the
  // folder owner through in that case.
  if (isAdmin(user)) {
    const { data: folder } = await admin
      .from('folders')
      .select('owner_id')
      .eq('id', folderId)
      .maybeSingle()
    if (folder && folder.owner_id !== user.id) {
      return publishSiteAsUser(admin, folder.owner_id, folderId, rawSlug, options)
    }
  }
  return publishSiteAsUser(admin, user.id, folderId, rawSlug, options)
}

export async function unpublishSite(
  siteId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in to unpublish.' }
  const admin = createAdminClient()
  const site = await loadSiteWithOwnerGate(admin, siteId, user.id, isAdmin(user))
  if (!site) return { ok: false, error: 'Site not found.' }

  // Deleting the row frees the slug; documents keep page_slug/positions
  // (site_id clears via ON DELETE SET NULL) so republish restores URLs.
  const { error } = await admin.from('sites').delete().eq('id', siteId)
  if (error) {
    console.error('[sites] unpublishSite error:', error)
    return { ok: false, error: 'Failed to unpublish site.' }
  }
  revalidatePath(`/site/${site.slug}`)
  revalidatePath('/sitemap.xml')
  return { ok: true }
}

export async function setSiteIndexPage(
  siteId: string,
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in first.' }
  const admin = createAdminClient()
  const site = await loadSiteWithOwnerGate(admin, siteId, user.id, isAdmin(user))
  if (!site) return { ok: false, error: 'Site not found.' }

  const { error } = await admin
    .from('sites')
    .update({ index_document_id: documentId, updated_at: new Date().toISOString() })
    .eq('id', siteId)
  if (error) return { ok: false, error: 'Failed to set index page.' }
  revalidatePath(`/site/${site.slug}`)
  return { ok: true }
}

export async function setPageSlug(
  documentId: string,
  rawPageSlug: string,
): Promise<{ ok: true; pageSlug: string } | { ok: false; error: string }> {
  const validation = await validateSlug(rawPageSlug)
  if (!validation.ok) return { ok: false, error: validation.error }

  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in first.' }
  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id, site_id, page_slug')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc || !doc.site_id) return { ok: false, error: 'Document is not a site page.' }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
  }

  const { error } = await admin
    .from('documents')
    .update({ page_slug: validation.slug })
    .eq('id', documentId)
  if (error) {
    if ((error as { code?: string }).code === '23505') {
      return { ok: false, error: 'Another page in this site already uses that slug.' }
    }
    return { ok: false, error: 'Failed to rename page.' }
  }

  const { data: site } = await admin
    .from('sites')
    .select('slug')
    .eq('id', doc.site_id)
    .maybeSingle()
  if (site) {
    // Only the renamed page + old URL + index need immediate freshness;
    // sidebar links elsewhere ride the 60s SWR window by design.
    revalidatePath(`/site/${site.slug}/${validation.slug}`)
    if (doc.page_slug) revalidatePath(`/site/${site.slug}/${doc.page_slug}`)
    revalidatePath(`/site/${site.slug}`)
  }
  return { ok: true, pageSlug: validation.slug }
}

export async function reorderPages(
  siteId: string,
  orderedDocumentIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in first.' }
  const admin = createAdminClient()
  const site = await loadSiteWithOwnerGate(admin, siteId, user.id, isAdmin(user))
  if (!site) return { ok: false, error: 'Site not found.' }

  let position = 0
  for (const id of orderedDocumentIds) {
    position += 10
    await admin
      .from('documents')
      .update({ page_position: position })
      .eq('id', id)
      .eq('site_id', siteId)
  }
  revalidatePath(`/site/${site.slug}`)
  return { ok: true }
}

export async function updateSiteSettings(
  siteId: string,
  settings: Partial<Pick<Site, 'name' | 'access' | 'theme'>>,
): Promise<SiteResult> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in first.' }
  const admin = createAdminClient()
  const site = await loadSiteWithOwnerGate(admin, siteId, user.id, isAdmin(user))
  if (!site) return { ok: false, error: 'Site not found.' }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (settings.name !== undefined) update.name = settings.name
  if (settings.access !== undefined) update.access = settings.access
  if (settings.theme !== undefined) update.theme = { ...site.theme, ...settings.theme }

  const { data, error } = await admin
    .from('sites')
    .update(update)
    .eq('id', siteId)
    .select('*')
    .single()
  if (error || !data) return { ok: false, error: 'Failed to update site.' }
  revalidatePath(`/site/${site.slug}`)
  return { ok: true, site: data as Site }
}

/**
 * Re-adopt docs into a site (e.g. after bulk moves) — dashboard "refresh
 * pages" affordance and repair path.
 */
export async function refreshSitePages(siteId: string): Promise<SiteResult> {
  const user = await requireUser()
  if (!user) return { ok: false, error: 'Sign in first.' }
  const admin = createAdminClient()
  const site = await loadSiteWithOwnerGate(admin, siteId, user.id, isAdmin(user))
  if (!site) return { ok: false, error: 'Site not found.' }
  await adoptSiteDocuments(admin, site)
  revalidatePath(`/site/${site.slug}`)
  return { ok: true, site }
}

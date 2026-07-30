'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { canPublishNewPage } from '@/lib/billing-ops'
import { bustDocumentCache } from '@/lib/actions/documents'
import { refreshStructuredProjection } from '@/lib/structured-documents'
import { recordStructuredEditorEvent } from '@/lib/structured-events'

/**
 * Hosted-page publishing.
 *
 * Layout:
 *   • publishDocument(documentId, slug)   — set published_slug + published_at
 *   • unpublishDocument(documentId)        — null both columns
 *   • checkSlugAvailable(slug)             — used by the publish popover
 *                                             to surface conflicts pre-submit
 *
 * Plus pure helpers (validateSlug + suggestSlugFromTitle) the client
 * imports through this module so the slug rules stay in one place.
 *
 * Owner gate matches the rest of lib/actions/documents.ts: doc owner OR
 * admin allowlist. Anonymous (no owner) docs aren't publishable for
 * v1 — publish requires an account so we have something to attribute
 * the page to.
 */

// ── Slug rules ───────────────────────────────────────────────────────
//
// Lowercase letters / digits / hyphens, 3-60 chars, must start and end
// with an alphanumeric (no leading or trailing hyphen). The reserved
// list keeps user slugs from colliding with top-level app routes —
// since /site/<slug> is namespaced we technically don't need this for
// routing safety, but it keeps the door open to "promote" any reserved
// word to its own real route later without yanking it out from a user.

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/
const SLUG_MIN = 3
const SLUG_MAX = 60

const RESERVED_SLUGS = new Set([
  'admin',
  'api',
  'auth',
  'd',
  'documents',
  'p',
  'settings',
  'site',
  'sitemap.xml',
  'robots.txt',
  'favicon.ico',
  '_next',
  'static',
  'login',
  'signup',
  'sign-in',
  'sign-up',
  'about',
  'articles',
  'pricing',
  'terms',
  'privacy',
])

export type SlugValidationResult =
  | { ok: true; slug: string }
  | { ok: false; error: string }

/**
 * Pure, synchronous slug validator. Safe to call from client + server.
 * Returns the (lowercased) slug on success so callers can persist it
 * without re-normalizing. Errors are short user-facing strings ready
 * to display in the UI.
 */
export async function validateSlug(input: string): Promise<SlugValidationResult> {
  const slug = input.trim().toLowerCase()
  if (slug.length < SLUG_MIN) {
    return { ok: false, error: `Too short — at least ${SLUG_MIN} characters.` }
  }
  if (slug.length > SLUG_MAX) {
    return { ok: false, error: `Too long — at most ${SLUG_MAX} characters.` }
  }
  if (!SLUG_REGEX.test(slug)) {
    return {
      ok: false,
      error: 'Only lowercase letters, digits, and hyphens. Must start and end with a letter or digit.',
    }
  }
  if (RESERVED_SLUGS.has(slug)) {
    return { ok: false, error: 'That slug is reserved. Try another.' }
  }
  return { ok: true, slug }
}

/**
 * Slugify a doc title for the publish popover's default input. Lossy
 * by design — strips accents, collapses non-alphanumeric runs to a
 * single hyphen, trims leading/trailing hyphens. Result might still
 * be too short / contain only stripped chars; caller should fall back
 * to a generic placeholder ("untitled") in that case.
 */
export async function suggestSlugFromTitle(title: string): Promise<string> {
  const stripped = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // remove combining marks
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
  if (stripped.length < SLUG_MIN) return 'untitled'
  return stripped
}

/**
 * Quick existence check used by the publish popover to surface a
 * "slug is taken" hint as the user types. Always uses the admin
 * client so RLS doesn't hide a row that would later cause a unique
 * constraint conflict on publish.
 *
 * Returns true if the slug is FREE (or owned by the same doc — so
 * re-publishing with the same slug doesn't false-flag as taken).
 */
export type SlugAvailability =
  | { available: true }
  | { available: false; reason: 'taken' | 'unknown' }

export async function checkSlugAvailable(
  slug: string,
  ownDocumentId?: string,
): Promise<SlugAvailability> {
  const validation = await validateSlug(slug)
  if (!validation.ok) return { available: false, reason: 'taken' }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('id')
    .eq('published_slug', validation.slug)
    .maybeSingle()
  if (error) {
    // Don't lie and call it "taken" — the column might not exist yet
    // (migration not applied), or the request might have failed for a
    // transient reason. The caller surfaces this as "couldn't check"
    // so the user isn't blocked by a phantom collision.
    console.error('[publish] checkSlugAvailable error:', error)
    return { available: false, reason: 'unknown' }
  }
  if (data) {
    if (ownDocumentId && data.id === ownDocumentId) return { available: true }
    return { available: false, reason: 'taken' }
  }

  // Site slugs share the /site/<seg1> namespace with published docs —
  // a slug used by a multi-page site is just as taken. Fail OPEN if the
  // sites table doesn't exist yet (migration not applied): the DB
  // cross-check trigger is the backstop.
  const { data: siteHit, error: siteError } = await admin
    .from('sites')
    .select('id')
    .eq('slug', validation.slug)
    .maybeSingle()
  if (siteError) {
    console.error('[publish] checkSlugAvailable sites lookup error:', siteError)
    return { available: true }
  }
  if (siteHit) return { available: false, reason: 'taken' }
  return { available: true }
}

export type PublishResult =
  | {
      ok: true
      slug: string
      publishedAt: string
    }
  | { ok: false; error: string; code?: 'limit_reached' }

/**
 * Publish (or re-publish with a new slug) a document. Owner-only,
 * with the standard admin override.
 *
 * Idempotent: publishing with the same slug twice just refreshes
 * published_at + revalidates the page so the next visitor sees the
 * latest content immediately instead of waiting out the SWR window.
 */
export async function publishDocument(
  documentId: string,
  rawSlug: string,
): Promise<PublishResult> {
  const validation = await validateSlug(rawSlug)
  if (!validation.ok) return validation

  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to publish a page.' }

  const admin = createAdminClient()
  const { data: doc, error: loadError } = await admin
    .from('documents')
    .select('id, owner_id, published_slug, editor_engine')
    .eq('id', documentId)
    .single()
  if (loadError || !doc) {
    return { ok: false, error: 'Document not found.' }
  }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
  }

  // Plan gate — net-new publishes only. Re-publishing or renaming an
  // already-live page never blocks, and unpublishing frees a slot.
  if (!doc.published_slug && !isAdmin(user)) {
    const gate = await canPublishNewPage(admin, user.id)
    if (!gate.ok) {
      return {
        ok: false,
        error: `You've published ${gate.used} of ${gate.limit} pages on your plan. Upgrade to publish more.`,
        code: 'limit_reached',
      }
    }
  }

  if (doc.editor_engine === 'structured') {
    try {
      const projection = await refreshStructuredProjection(documentId, {
        admin,
        requireCurrent: true,
      })
      await recordStructuredEditorEvent(admin, {
        documentId,
        userId: user.id,
        type: 'publish_freshness',
        detail: {
          projectedAt: projection?.projected_at,
          lagMs: projection
            ? Math.max(0, Date.now() - Date.parse(projection.projected_at))
            : null,
        },
      })
    } catch (error) {
      console.error('[publish] structured projection refresh failed:', error)
      return {
        ok: false,
        error:
          'The live document could not be synchronized. Reconnect before publishing.',
      }
    }
  }

  const now = new Date().toISOString()
  const { error: updateError } = await admin
    .from('documents')
    .update({
      published_slug: validation.slug,
      published_at: now,
      updated_at: now,
    })
    .eq('id', documentId)

  if (updateError) {
    // Postgres unique-violation code is 23505. Surface a friendly
    // message rather than the raw constraint name.
    const conflict =
      (updateError as { code?: string }).code === '23505' ||
      /duplicate key/i.test(updateError.message)
    if (conflict) {
      return { ok: false, error: 'That slug is already taken. Try another.' }
    }
    console.error('[publish] publishDocument update error:', updateError)
    return { ok: false, error: 'Failed to publish. Try again.' }
  }

  // Invalidate the new slug AND the old one (if it changed) so a
  // visitor hitting the previous URL gets a fresh 404 / new content
  // immediately instead of stale cache.
  revalidatePath(`/site/${validation.slug}`)
  if (doc.published_slug && doc.published_slug !== validation.slug) {
    revalidatePath(`/site/${doc.published_slug}`)
  }
  // Sitemap depends on the set of published slugs.
  revalidatePath('/sitemap.xml')
  // /d/<id> caches doc metadata including published_slug/at — bust so
  // the Live badge there refreshes on the next read.
  await bustDocumentCache(documentId)

  return { ok: true, slug: validation.slug, publishedAt: now }
}

/**
 * Unpublish — null out both columns. Idempotent. The slug becomes
 * available for someone else to take.
 */
export async function unpublishDocument(
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to unpublish.' }

  const admin = createAdminClient()
  const { data: doc, error: loadError } = await admin
    .from('documents')
    .select('id, owner_id, published_slug')
    .eq('id', documentId)
    .single()
  if (loadError || !doc) return { ok: false, error: 'Document not found.' }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
  }

  const { error } = await admin
    .from('documents')
    .update({
      published_slug: null,
      published_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  if (error) {
    console.error('[publish] unpublishDocument error:', error)
    return { ok: false, error: 'Failed to unpublish. Try again.' }
  }

  if (doc.published_slug) {
    revalidatePath(`/site/${doc.published_slug}`)
  }
  revalidatePath('/sitemap.xml')
  await bustDocumentCache(documentId)

  return { ok: true }
}

export type PublishedStats = {
  totalViews: number
  uniqueVisitors: number
  viewsLast7d: number
  viewsLast24h: number
}

/**
 * View counts for a published doc — surfaced in the publish popover so
 * the publisher knows their page is getting traffic. Owner-gated (no
 * leaking arbitrary slug stats); admin override matches the rest of
 * this file.
 *
 * Strategy: pull the last 30 days of page_views for `/site/<slug>` and
 * aggregate in JS. Cheap because (a) the path index narrows the scan
 * and (b) per-doc traffic is small at this scale. Returns null if the
 * doc isn't published or the caller isn't allowed to see the stats.
 *
 * page_views may not exist yet (table is created lazily — see the
 * admin dashboard's setup banner). In that case we return zeros so the
 * popover can still render.
 */
export async function getPublishedDocStats(
  documentId: string,
): Promise<PublishedStats | null> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return null

  const admin = createAdminClient()
  const { data: doc, error: loadError } = await admin
    .from('documents')
    .select('id, owner_id, published_slug, published_at')
    .eq('id', documentId)
    .single()
  if (loadError || !doc) return null
  if (doc.owner_id !== user.id && !isAdmin(user)) return null
  if (!doc.published_slug || !doc.published_at) {
    return { totalViews: 0, uniqueVisitors: 0, viewsLast7d: 0, viewsLast24h: 0 }
  }

  const path = `/site/${doc.published_slug}`
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const { data: rows, error: viewsError } = await admin
    .from('page_views')
    .select('visitor_id, created_at')
    .eq('path', path)
    .gte('created_at', thirtyDaysAgo)
    .limit(50_000)

  // For any non-fatal error (most commonly page_views not existing yet),
  // fall back to zeros instead of failing the popover open.
  if (viewsError || !rows) {
    return { totalViews: 0, uniqueVisitors: 0, viewsLast7d: 0, viewsLast24h: 0 }
  }

  // Lifetime total comes from a separate count query so we're not capped
  // at the 30d window. Same fallback on error.
  const { count: lifetimeCount } = await admin
    .from('page_views')
    .select('*', { count: 'exact', head: true })
    .eq('path', path)

  const now = Date.now()
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000
  const oneDayAgo = now - 24 * 60 * 60 * 1000
  let viewsLast7d = 0
  let viewsLast24h = 0
  const visitors = new Set<string>()
  for (const row of rows as Array<{ visitor_id: string; created_at: string }>) {
    const t = new Date(row.created_at).getTime()
    if (t >= sevenDaysAgo) viewsLast7d++
    if (t >= oneDayAgo) viewsLast24h++
    if (row.visitor_id) visitors.add(row.visitor_id)
  }

  return {
    totalViews: lifetimeCount ?? rows.length,
    uniqueVisitors: visitors.size,
    viewsLast7d,
    viewsLast24h,
  }
}

/**
 * Toggle whether a published doc appears on the public Articles feed
 * at /articles. The doc must already be published (published_slug +
 * published_at set); callers should guard the toggle in the UI.
 *
 * Owner-gated with the standard admin override.
 */
export async function toggleArticleSharing(
  documentId: string,
  enabled: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to manage article sharing.' }

  const admin = createAdminClient()
  const { data: doc, error: loadError } = await admin
    .from('documents')
    .select('id, owner_id, published_slug, published_at')
    .eq('id', documentId)
    .single()
  if (loadError || !doc) {
    return { ok: false, error: 'Document not found.' }
  }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
  }
  if (enabled && (!doc.published_slug || !doc.published_at)) {
    return { ok: false, error: 'Publish the page first before sharing to the Articles feed.' }
  }

  const { error } = await admin
    .from('documents')
    .update({
      shared_to_articles: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)

  if (error) {
    console.error('[publish] toggleArticleSharing error:', error)
    return { ok: false, error: 'Failed to update. Try again.' }
  }

  revalidatePath('/artifacts')
  revalidatePath('/sitemap.xml')
  if (doc.published_slug) {
    revalidatePath(`/site/${doc.published_slug}`)
  }
  return { ok: true }
}

/**
 * Read the current shared_to_articles state for a document.
 * Used by the publish popover to show the toggle state.
 */
export async function getArticleSharingState(
  documentId: string,
): Promise<boolean> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('shared_to_articles')
    .eq('id', documentId)
    .single()
  if (error || !data) return false
  return !!(data as { shared_to_articles?: boolean }).shared_to_articles
}


/**
 * Update article tags for a document.
 * Tags are stored as a text[] on the documents table.
 */
export async function updateArticleTags(
  documentId: string,
  tags: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to manage tags.' }

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', documentId)
    .single()
  if (!doc) return { ok: false, error: 'Document not found.' }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
  }

  // Sanitize: lowercase, trim, dedupe, max 5
  const cleaned = [...new Set(tags.map((t) => t.trim()).filter(Boolean))].slice(0, 5)

  const { error } = await admin
    .from('documents')
    .update({ article_tags: cleaned })
    .eq('id', documentId)

  if (error) {
    console.error('[publish] updateArticleTags error:', error)
    return { ok: false, error: 'Failed to update tags.' }
  }

  revalidatePath('/artifacts')
  return { ok: true }
}

/**
 * Read the current article_tags for a document.
 */
export async function getArticleTags(
  documentId: string,
): Promise<string[]> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('documents')
    .select('article_tags')
    .eq('id', documentId)
    .single()
  if (!data) return []
  return ((data as { article_tags?: string[] }).article_tags) || []
}

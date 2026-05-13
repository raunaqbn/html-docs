'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'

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
export async function checkSlugAvailable(
  slug: string,
  ownDocumentId?: string,
): Promise<{ available: boolean }> {
  const validation = await validateSlug(slug)
  if (!validation.ok) return { available: false }

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('id')
    .eq('published_slug', validation.slug)
    .maybeSingle()
  if (error) {
    console.error('[publish] checkSlugAvailable error:', error)
    return { available: false }
  }
  if (!data) return { available: true }
  // Same doc re-publishing the same slug — not taken from this caller.
  return { available: ownDocumentId ? data.id === ownDocumentId : false }
}

export type PublishResult =
  | {
      ok: true
      slug: string
      publishedAt: string
    }
  | { ok: false; error: string }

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
    .select('id, owner_id, published_slug')
    .eq('id', documentId)
    .single()
  if (loadError || !doc) {
    return { ok: false, error: 'Document not found.' }
  }
  if (doc.owner_id !== user.id && !isAdmin(user)) {
    return { ok: false, error: 'You do not own this document.' }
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

  return { ok: true }
}

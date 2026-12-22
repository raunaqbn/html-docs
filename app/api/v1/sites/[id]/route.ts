/**
 * /api/v1/sites/:id — one site.
 *
 *   GET    — site + its pages (id, title, page_slug, position, sync path).
 *   PATCH  — update settings: { name?, access?, theme?, index_document_id? }
 *   DELETE — unpublish (deletes the sites row; documents keep their page
 *            metadata so a republish restores the same URLs).
 *
 * Auth: account-level agent key; the key's user must own the site.
 */

import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../../_auth'
import { jsonError } from '../../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { readPages } from '@/lib/db-pages'
import { type Site } from '@/lib/site-ops'
import { revalidatePath } from 'next/cache'

async function loadOwnedSite(
  req: NextRequest,
  id: string,
  kind: 'read' | 'write',
): Promise<
  | { error: NextResponse }
  | { admin: ReturnType<typeof import('@/lib/supabase/admin').createAdminClient>; site: Site; userId: string }
> {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return { error: jsonError(auth.status, auth.error) }
  const limit = checkRateLimit(auth.credentialId, kind)
  if (!limit.ok) return { error: jsonError(429, 'Rate limit exceeded. Retry shortly.') }

  const { data } = await auth.admin.from('sites').select('*').eq('id', id).maybeSingle()
  if (!data) return { error: jsonError(404, 'Site not found.') }
  const site = data as Site
  if (site.owner_id !== auth.userId) {
    return { error: jsonError(403, 'You do not own this site.') }
  }
  return { admin: auth.admin, site, userId: auth.userId }
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await loadOwnedSite(req, id, 'read')
  if ('error' in guard) return guard.error

  const pages = await readPages((from, to) => guard.admin
    .from('documents')
    .select('id, title, page_slug, page_position, sync_source_path, sync_hash, updated_at')
    .eq('site_id', guard.site.id)
    .is('parent_document_id', null)
    .order('page_position').order('id').range(from, to))

  return NextResponse.json({ site: guard.site, pages }, {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await loadOwnedSite(req, id, 'write')
  if ('error' in guard) return guard.error

  let body: {
    name?: string
    access?: 'public' | 'private'
    theme?: Record<string, unknown>
    index_document_id?: string
  } = {}
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Invalid JSON body.')
  }
  if (body.access && body.access !== 'public' && body.access !== 'private') {
    return jsonError(400, "access must be 'public' or 'private'.")
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (body.name !== undefined) update.name = body.name
  if (body.access !== undefined) update.access = body.access
  if (body.theme !== undefined) update.theme = { ...guard.site.theme, ...body.theme }
  if (body.index_document_id !== undefined) update.index_document_id = body.index_document_id

  const { data, error } = await guard.admin
    .from('sites')
    .update(update)
    .eq('id', guard.site.id)
    .select('*')
    .single()
  if (error || !data) return jsonError(500, 'Failed to update site.')

  revalidatePath(`/site/${guard.site.slug}`)
  return NextResponse.json({ site: data })
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await loadOwnedSite(req, id, 'write')
  if ('error' in guard) return guard.error

  const { error } = await guard.admin.from('sites').delete().eq('id', guard.site.id)
  if (error) return jsonError(500, 'Failed to unpublish site.')

  revalidatePath(`/site/${guard.site.slug}`)
  revalidatePath('/sitemap.xml')
  return NextResponse.json({ ok: true })
}

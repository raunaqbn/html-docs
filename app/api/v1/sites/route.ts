/**
 * /api/v1/sites — multi-page documentation sites (a published folder).
 *
 *   GET  — list the caller's sites.
 *   POST — create/publish a site from a folder the caller owns.
 *          Body: { folder_id: string, slug: string, name?: string,
 *                  access?: 'public' | 'private' }
 *          Creates the folder too when `folder_id` is omitted and
 *          `folder_title` is provided (one-call bootstrap for agents).
 *
 * Auth: account-level agent key (Authorization: Bearer hdk_…) — same
 * contract as /api/v1/webhooks. Site publishing is an account concern;
 * per-doc tokens can't grant it.
 */

import { NextRequest, NextResponse } from 'next/server'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit } from '@/lib/rate-limit'
import { publishSiteAsUser } from '@/lib/site-ops'

export async function GET(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'read')
  if (!limit.ok) {
    return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  }

  const { data, error } = await auth.admin
    .from('sites')
    .select('id, folder_id, slug, name, access, index_document_id, published_at, created_at, updated_at')
    .eq('owner_id', auth.userId)
    .order('created_at', { ascending: false })
  if (error) return jsonError(500, 'Failed to list sites.')
  return NextResponse.json({ sites: data ?? [] })
}

export async function POST(req: NextRequest) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const limit = checkRateLimit(auth.credentialId, 'write')
  if (!limit.ok) {
    return jsonError(429, 'Rate limit exceeded. Retry shortly.')
  }

  let body: {
    folder_id?: string
    folder_title?: string
    slug?: string
    name?: string
    access?: 'public' | 'private'
  } = {}
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Invalid JSON body.')
  }
  if (!body.slug) return jsonError(400, 'slug is required.')
  if (body.access && body.access !== 'public' && body.access !== 'private') {
    return jsonError(400, "access must be 'public' or 'private'.")
  }

  const admin = auth.admin

  // Resolve or bootstrap the folder.
  let folderId: string
  if (!body.folder_id) {
    if (!body.folder_title) {
      return jsonError(400, 'Provide folder_id, or folder_title to create one.')
    }
    const { data: folder, error } = await admin
      .from('folders')
      .insert({ owner_id: auth.userId, title: body.folder_title })
      .select('id')
      .single()
    if (error || !folder?.id) return jsonError(500, 'Failed to create folder.')
    folderId = folder.id
  } else {
    folderId = body.folder_id
    const { data: folder } = await admin
      .from('folders')
      .select('id, owner_id')
      .eq('id', folderId)
      .maybeSingle()
    if (!folder) return jsonError(404, 'Folder not found.')
    if (folder.owner_id !== auth.userId) {
      return jsonError(403, 'You can only publish folders you own.')
    }
  }

  const result = await publishSiteAsUser(admin, auth.userId, folderId, body.slug, {
    name: body.name,
    access: body.access,
  })
  if (!result.ok) return jsonError(422, result.error)

  return NextResponse.json(
    {
      site: result.site,
      url: `/site/${result.site.slug}`,
    },
    { status: 201 },
  )
}

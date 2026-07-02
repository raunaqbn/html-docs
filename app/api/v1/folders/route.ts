/**
 * /api/v1/folders — account-level folder collection.
 *
 *   POST — create a folder            { name, parent_folder_id? }
 *   GET  — list the caller's folders  ?limit= &offset=
 *
 * Both require an agent API key (account scope); a folder share token is
 * scoped to a single folder and can't create/list across the account.
 */

import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { resolveAccountAuth } from '../_auth'
import { jsonError } from '../_helpers'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'

const FOLDER_COLUMNS =
  'id, owner_id, parent_folder_id, title, visibility, share_token, share_code, share_can_edit, created_at, updated_at'

export async function POST(req: NextRequest) {
  pruneRateLimitBuckets()
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const rl = checkRateLimit(auth.credentialId, 'write')
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Slow down and retry.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
    )
  }

  let body: { name?: string; parent_folder_id?: string | null } = {}
  try {
    body = await req.json()
  } catch {
    /* empty body is fine — defaults below */
  }
  const name = (body.name || '').trim() || 'Untitled folder'
  const parentId = body.parent_folder_id ?? null
  const { admin, userId } = auth

  // If nesting, the caller must own the parent folder.
  if (parentId) {
    const { data: parent } = await admin
      .from('folders')
      .select('id, owner_id')
      .eq('id', parentId)
      .maybeSingle()
    if (!parent) return jsonError(404, 'Parent folder not found.')
    if (parent.owner_id !== userId) {
      return jsonError(403, 'You do not own the parent folder.')
    }
  }

  const { data, error } = await admin
    .from('folders')
    .insert({
      id: randomUUID(),
      owner_id: userId,
      parent_folder_id: parentId,
      title: name,
      visibility: 'private',
    })
    .select(FOLDER_COLUMNS)
    .single()

  if (error || !data) {
    return jsonError(500, 'Failed to create folder.')
  }
  return NextResponse.json({ folder: data }, { status: 201 })
}

export async function GET(req: NextRequest) {
  pruneRateLimitBuckets()
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return jsonError(auth.status, auth.error)
  const rl = checkRateLimit(auth.credentialId, 'read')
  if (!rl.ok) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Slow down and retry.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
    )
  }
  const { admin, userId } = auth

  const limit = Math.min(
    Math.max(parseInt(req.nextUrl.searchParams.get('limit') ?? '100', 10), 1),
    200,
  )
  const offset = Math.max(
    parseInt(req.nextUrl.searchParams.get('offset') ?? '0', 10),
    0,
  )
  const parentParam = req.nextUrl.searchParams.get('parent_folder_id')

  let query = admin
    .from('folders')
    .select(FOLDER_COLUMNS)
    .eq('owner_id', userId)
    .order('title', { ascending: true })
    .range(offset, offset + limit - 1)

  if (parentParam === 'null' || parentParam === '') {
    query = query.is('parent_folder_id', null)
  } else if (parentParam) {
    query = query.eq('parent_folder_id', parentParam)
  }

  const { data: folders } = await query
  return NextResponse.json({ folders: folders ?? [], limit, offset })
}

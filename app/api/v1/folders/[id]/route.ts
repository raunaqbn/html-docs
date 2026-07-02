/**
 * /api/v1/folders/:id — one folder.
 *
 *   GET    — folder metadata + contents (subfolders + documents)
 *   PATCH  — rename / move / visibility  { name?, parent_folder_id?, visibility? }
 *   DELETE — delete folder (owner only); its documents fall back to root
 */

import { NextRequest, NextResponse } from 'next/server'
import { guardFolderRequest, jsonError } from '../../_helpers'
import { isFolderInChain } from '@/lib/access/folder-access'

const FOLDER_COLUMNS =
  'id, owner_id, parent_folder_id, title, visibility, share_token, share_code, share_can_edit, created_at, updated_at'
const DOC_COLUMNS =
  'id, title, visibility, updated_at, published_slug, share_token, folder_id'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardFolderRequest(req, id, 'read')
  if ('error' in guard) return guard.error
  const { admin, folder } = guard.ctx

  const [{ data: subfolders }, { data: documents }] = await Promise.all([
    admin
      .from('folders')
      .select(FOLDER_COLUMNS)
      .eq('parent_folder_id', id)
      .order('title', { ascending: true }),
    admin
      .from('documents')
      .select(DOC_COLUMNS)
      .eq('folder_id', id)
      .is('parent_document_id', null)
      .order('updated_at', { ascending: false }),
  ])

  return NextResponse.json({
    folder,
    subfolders: subfolders ?? [],
    documents: documents ?? [],
  })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardFolderRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { admin } = guard.ctx

  let body: {
    name?: string
    title?: string
    parent_folder_id?: string | null
    visibility?: 'private' | 'unlisted' | 'public'
  } = {}
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Invalid JSON body.')
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  const newTitle = (body.title ?? body.name)?.trim()
  if (newTitle) update.title = newTitle
  if (body.visibility) update.visibility = body.visibility

  if (body.parent_folder_id !== undefined) {
    const newParent = body.parent_folder_id
    if (newParent) {
      if (newParent === id) return jsonError(400, 'A folder cannot be its own parent.')
      if (await isFolderInChain(admin, id, newParent)) {
        return jsonError(400, 'Cannot move a folder into itself or a descendant.')
      }
    }
    update.parent_folder_id = newParent
  }

  const { data, error } = await admin
    .from('folders')
    .update(update)
    .eq('id', id)
    .select(FOLDER_COLUMNS)
    .single()
  if (error || !data) return jsonError(500, 'Failed to update folder.')
  return NextResponse.json({ folder: data })
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardFolderRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { admin, folder, userId } = guard.ctx

  // Delete is owner-only (not a mere editor collaborator).
  if (!userId || folder.owner_id !== userId) {
    return jsonError(403, 'Only the folder owner can delete it.')
  }

  // Rescue documents in this folder + all descendants back to root before
  // the FK cascade removes the subfolders.
  const subtree: string[] = [id]
  let frontier = [id]
  for (let i = 0; i < 100 && frontier.length > 0; i++) {
    const { data } = await admin
      .from('folders')
      .select('id')
      .in('parent_folder_id', frontier)
    const next = (data ?? []).map((r) => r.id as string)
    if (next.length === 0) break
    subtree.push(...next)
    frontier = next
  }
  await admin.from('documents').update({ folder_id: null }).in('folder_id', subtree)

  const { error } = await admin.from('folders').delete().eq('id', id)
  if (error) return jsonError(500, 'Failed to delete folder.')
  return NextResponse.json({ ok: true })
}

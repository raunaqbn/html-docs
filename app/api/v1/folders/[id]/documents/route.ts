/**
 * /api/v1/folders/:id/documents — put an existing document into a folder.
 *
 *   POST { document_id } — move a doc the caller owns into this folder.
 *
 * Requires write access to the folder AND ownership of the document (an
 * agent key acts as its user; a folder token can file a doc only when the
 * caller also proves ownership of that doc via its own token — for the
 * common agent-key case, ownership is checked against the key's user).
 */

import { NextRequest, NextResponse } from 'next/server'
import { guardFolderRequest, jsonError } from '../../../_helpers'
import { syncDocumentSiteMembershipOps } from '@/lib/site-ops'

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  const guard = await guardFolderRequest(req, id, 'write')
  if ('error' in guard) return guard.error
  const { admin, userId } = guard.ctx

  let body: { document_id?: string } = {}
  try {
    body = await req.json()
  } catch {
    return jsonError(400, 'Invalid JSON body.')
  }
  const documentId = body.document_id
  if (!documentId) return jsonError(400, 'document_id is required.')

  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', documentId)
    .maybeSingle()
  if (!doc) return jsonError(404, 'Document not found.')

  // Ownership: an agent key may only file documents its user owns.
  if (!userId || doc.owner_id !== userId) {
    return jsonError(403, 'You can only add documents you own to a folder.')
  }

  const { error } = await admin
    .from('documents')
    .update({ folder_id: id, updated_at: new Date().toISOString() })
    .eq('id', documentId)
  if (error) return jsonError(500, 'Failed to add document to folder.')
  // Denormalized site membership follows the folder chain (best-effort).
  try {
    await syncDocumentSiteMembershipOps(admin, documentId)
  } catch (e) {
    console.error('[api/folders/documents] site membership sync failed:', e)
  }
  return NextResponse.json({ ok: true, document_id: documentId, folder_id: id })
}

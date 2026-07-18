import { NextRequest, NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import { restoreVersionAdmin } from '@/lib/versions-api-ops'
import { guardDocRequest, jsonError } from '../../../../../_helpers'
import { apiActor } from '../../../../../_auth'

/**
 * Restore a document to a previous version.
 *
 * `POST /api/v1/docs/:id/versions/:versionId/restore`
 *
 * The document's current state is captured as a new version first, so
 * the restore is itself undoable. The document content + regions are
 * then overwritten from the target version's snapshot.
 */

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; versionId: string }> },
) {
  try {
    const { id, versionId } = await params
    const guard = await guardDocRequest(req, id, 'write')
    if ('error' in guard) return guard.error
    const { admin } = guard.ctx

    const ok = await restoreVersionAdmin(admin, id, versionId, apiActor(guard.ctx))
    if (!ok) {
      return jsonError(404, 'Version not found for this document.')
    }

    revalidatePath(`/documents/${id}`)
    revalidatePath(`/d/${id}`)
    return NextResponse.json({ id, restored_from: versionId })
  } catch (error) {
    console.error('[v1/docs/:id/versions/:versionId/restore] failed:', error)
    return jsonError(500, 'Failed to restore version.')
  }
}

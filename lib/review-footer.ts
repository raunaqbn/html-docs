import type { Document } from '@/lib/types'

type ReviewDocument = Pick<Document, 'visibility' | 'workspace_id' | 'owner_id'>

// An absent billing table must never be interpreted as a free plan.
export async function canShowReviewFooter(
  doc: ReviewDocument,
  canEdit: boolean,
  isFreeOwner: (ownerId: string) => Promise<boolean>,
): Promise<boolean> {
  if (canEdit || doc.workspace_id !== null) return false
  if (doc.visibility !== 'public' && doc.visibility !== 'unlisted') return false
  if (doc.owner_id === null) return true
  if (!doc.owner_id) return false
  try {
    return await isFreeOwner(doc.owner_id)
  } catch {
    return false
  }
}

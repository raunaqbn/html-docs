'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { getCachedUser } from '@/lib/supabase/current-user'
import {
  getDocumentShareSettingsAdmin,
  updateDocumentSharingAdmin,
  type DocumentVisibility,
} from '@/lib/document-sharing-ops'

export type { DocumentVisibility, DocumentShareSettings } from '@/lib/document-sharing-ops'

export async function getDocumentShareSettings(documentId: string) {
  const user = await getCachedUser()
  if (!user) throw new Error('Sign in to manage sharing')
  return getDocumentShareSettingsAdmin(createAdminClient(), user, documentId)
}

export async function updateDocumentSharing(
  documentId: string,
  input: { visibility: DocumentVisibility; shareCanEdit?: boolean },
) {
  const user = await getCachedUser()
  if (!user) throw new Error('Sign in to manage sharing')
  return updateDocumentSharingAdmin(createAdminClient(), user, documentId, input)
}

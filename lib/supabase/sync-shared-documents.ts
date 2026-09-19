import 'server-only'

import { cache } from 'react'
import { createAdminClient } from './admin'
import { getCachedUser } from './current-user'
import { deliverSharedDocuments } from '@/lib/shared-document-delivery'

/** Repair older/missed deliveries once per authenticated request. */
export const syncSharedDocuments = cache(async () => {
  const user = await getCachedUser()
  if (!user) return
  try {
    await deliverSharedDocuments(createAdminClient(), user.id)
  } catch (error) {
    console.error('[sharing] Could not sync invitations:', error)
  }
})

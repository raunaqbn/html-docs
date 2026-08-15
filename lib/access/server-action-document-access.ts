import 'server-only'

import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

/**
 * Re-authorize exported server actions before they use the service-role client.
 * Server actions are remotely callable endpoints; being mounted from an
 * authorized page is not itself an authorization boundary.
 */
export async function resolveServerActionDocumentAccess(documentId: string) {
  const session = await createClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user?.id ?? null,
    email: user?.email ?? null,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })

  return { access, admin, user }
}

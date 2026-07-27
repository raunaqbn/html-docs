'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import type { RegionCommand } from '@html-docs/editor/regions/types'
import { applyRegionCommandsAdmin } from '@/lib/region-command-ops'

export async function applyDocsmithRegionCommands(
  documentId: string,
  commands: RegionCommand[],
) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return {
      ok: false as const,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'invalid' as const,
          message: 'Sign in to apply Docsmith formatting.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
  })
  if (!access.exists || !access.canEdit || access.editorEngine === 'structured') {
    return {
      ok: false as const,
      conflicts: [
        {
          commandIndex: -1,
          regionKey: '',
          reason: 'invalid' as const,
          message: !access.exists
            ? 'Document not found.'
            : 'You do not have permission to format this region document.',
        },
      ],
      appliedCommandIndexes: [],
      changedRegions: [],
    }
  }

  return applyRegionCommandsAdmin({
    admin,
    documentId,
    commands,
    author: { name: 'Docsmith' },
    recoveryName: 'Recovery point before Docsmith formatting',
  })
}

import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { resolveAccountAuth } from '@/app/api/v1/_auth'
import {
  getDocumentShareSettingsAdmin,
  updateDocumentSharingAdmin,
} from '@/lib/document-sharing-ops'
import { getShareBaseUrl } from '@/lib/share-url'

export const sharingInputSchema = z.object({
  visibility: z.enum(['private', 'unlisted', 'public']),
  share_can_edit: z.boolean().optional().describe('Allow link holders to edit. Defaults to false; always false for private documents.'),
}).strict()

/** Account identity is required: possessing an editable link cannot grant sharing management. */
export async function documentSharingApi(
  req: NextRequest,
  id: string,
  input?: z.infer<typeof sharingInputSchema>,
) {
  const auth = await resolveAccountAuth(req)
  if (!auth.ok) return auth
  const scope = input ? 'documents:write' : 'documents:read'
  if (auth.oauthScopes && !auth.oauthScopes.includes(scope)) {
    return { ok: false as const, status: 403, error: `The ${scope} scope is required.` }
  }
  // Fetch the real user so UI and API apply identical admin/SSO/workspace policies.
  const { data, error } = await auth.admin.auth.admin.getUserById(auth.userId)
  if (error || !data.user) {
    return { ok: false as const, status: 401, error: 'Account is unavailable.' }
  }
  try {
    const settings = input
      ? await updateDocumentSharingAdmin(auth.admin, data.user, id, {
          visibility: input.visibility,
          shareCanEdit: input.share_can_edit,
        })
      : await getDocumentShareSettingsAdmin(auth.admin, data.user, id)
    const base = getShareBaseUrl() || process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || req.nextUrl.origin
    const shareUrl = settings.visibility === 'private'
      ? null
      : settings.shareCode
        ? `${base}/s/${settings.shareCode}`
        : `${base}/d/${id}${settings.shareToken ? `?token=${encodeURIComponent(settings.shareToken)}` : ''}`
    return {
      ok: true as const,
      value: {
        id,
        visibility: settings.visibility,
        share_can_edit: settings.shareCanEdit,
        share_url: shareUrl,
        url: shareUrl || `${base}/documents/${id}`,
        workspace_policy: settings.workspacePolicy,
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Document not found') {
      return { ok: false as const, status: 404, error: message }
    }
    if (message === 'You do not have permission to manage sharing' ||
        message === 'Link sharing is blocked by your workspace policy' ||
        message === 'Link editing is blocked by your workspace policy') {
      return { ok: false as const, status: 403, error: message }
    }
    console.error('[document-sharing-api]', error)
    return { ok: false as const, status: 500, error: 'Could not manage document sharing.' }
  }
}

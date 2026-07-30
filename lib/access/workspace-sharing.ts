import type { User } from '@supabase/supabase-js'
import type { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { workspaceRoleForUser } from '@/lib/access/workspace-access'
import type {
  ExternalSharingPolicy,
  PublicLinkPolicy,
  WorkspaceRole,
} from '@/lib/workspace-types'

type AdminClient = ReturnType<typeof createAdminClient>

export interface DocumentShareManagerContext {
  document: {
    id: string
    title: string | null
    owner_id: string | null
    workspace_id: string | null
    visibility: 'private' | 'unlisted' | 'public'
    share_token: string | null
    share_code: string | null
    share_can_edit: boolean
  }
  workspace: {
    id: string
    external_sharing_policy: ExternalSharingPolicy
    public_link_policy: PublicLinkPolicy
    link_editing_allowed: boolean
  } | null
  workspaceRole: WorkspaceRole | null
  canApproveSharing: boolean
}

export async function requireDocumentShareManager(
  admin: AdminClient,
  documentId: string,
  user: User,
): Promise<DocumentShareManagerContext> {
  const { data: document } = await admin
    .from('documents')
    .select(
      'id, title, owner_id, workspace_id, visibility, share_token, share_code, share_can_edit',
    )
    .eq('id', documentId)
    .maybeSingle()
  if (!document) throw new Error('Document not found')

  let workspace: DocumentShareManagerContext['workspace'] = null
  let workspaceRole: WorkspaceRole | null = null
  if (document.workspace_id) {
    const { data } = await admin
      .from('workspaces')
      .select(
        'id, external_sharing_policy, public_link_policy, link_editing_allowed',
      )
      .eq('id', document.workspace_id)
      .maybeSingle()
    workspace = data as DocumentShareManagerContext['workspace']
    workspaceRole = await workspaceRoleForUser(admin, {
      userId: user.id,
      email: user.email,
      workspaceId: document.workspace_id,
      ssoProviderId: ssoProviderId(user),
    })
  }

  const canManage =
    isAdmin(user) ||
    document.owner_id === user.id ||
    workspaceRole === 'owner' ||
    workspaceRole === 'admin'
  if (!canManage) throw new Error('You do not have permission to manage sharing')

  return {
    document: document as DocumentShareManagerContext['document'],
    workspace,
    workspaceRole,
    canApproveSharing:
      isAdmin(user) || workspaceRole === 'owner' || workspaceRole === 'admin',
  }
}

export async function isAllowedWorkspaceShareEmail(
  admin: AdminClient,
  context: DocumentShareManagerContext,
  email: string,
): Promise<boolean> {
  if (!context.workspace || context.workspace.external_sharing_policy === 'allowed') {
    return true
  }
  const domain = email.toLowerCase().split('@')[1]
  if (!domain) return false
  const { data } = await admin
    .from('workspace_domains')
    .select('id')
    .eq('workspace_id', context.workspace.id)
    .eq('domain', domain)
    .not('verified_at', 'is', null)
    .maybeSingle()
  if (data) return true
  return (
    context.workspace.external_sharing_policy === 'admins_only' &&
    context.canApproveSharing
  )
}

export async function recordWorkspaceShareEvent(
  admin: AdminClient,
  context: DocumentShareManagerContext,
  actorUserId: string,
  eventType: string,
  metadata: Record<string, unknown> = {},
) {
  if (!context.workspace) return
  const { error } = await admin.from('workspace_audit_events').insert({
    workspace_id: context.workspace.id,
    actor_user_id: actorUserId,
    event_type: eventType,
    target_type: 'document',
    target_id: context.document.id,
    target_label: context.document.title || 'Untitled',
    metadata,
  })
  if (error) console.error('[workspace-sharing] audit event failed:', error.message)
}

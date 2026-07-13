/**
 * Workspace types (org-scoped shared doc collections). Kept in a standalone
 * module so API routes, server actions, access resolvers, and UI can all import
 * them without touching the shared editor model types.
 */

export type WorkspaceRole = 'member' | 'admin' | 'owner'

export interface Workspace {
  id: string
  name: string
  slug: string
  owner_id: string
  created_at: string
  updated_at: string
}

export interface WorkspaceMember {
  id: string
  workspace_id: string
  email: string
  /** Null for pre-signup email invites; filled in when the invitee signs in. */
  user_id: string | null
  role: WorkspaceRole
  invited_by: string | null
  created_at: string
}

export interface WorkspaceDomain {
  id: string
  workspace_id: string
  domain: string
  verify_token: string | null
  /** Membership is only granted once this is set. */
  verified_at: string | null
  created_at: string
}

/**
 * Workspace types (org-scoped shared doc collections). Kept in a standalone
 * module so API routes, server actions, access resolvers, and UI can all import
 * them without touching the shared editor model types.
 */

export type WorkspaceRole = 'member' | 'admin' | 'owner'
export type WorkspaceTier = 'pro' | 'enterprise'
export type WorkspaceStatus = 'trial' | 'active' | 'suspended'
export type ExternalSharingPolicy =
  | 'blocked'
  | 'verified_domains'
  | 'admins_only'
  | 'allowed'
export type PublicLinkPolicy = 'blocked' | 'admins_only' | 'allowed'
export type WorkspaceSsoStatus =
  | 'not_configured'
  | 'configuring'
  | 'configured'
  | 'active'
  | 'error'

export interface Workspace {
  id: string
  name: string
  slug: string
  owner_id: string
  subscription_tier: WorkspaceTier
  status: WorkspaceStatus
  external_sharing_policy: ExternalSharingPolicy
  public_link_policy: PublicLinkPolicy
  link_editing_allowed: boolean
  domain_auto_join_enabled: boolean
  default_member_role: Exclude<WorkspaceRole, 'owner'>
  require_sso: boolean
  sso_status: WorkspaceSsoStatus
  sso_domain: string | null
  sso_provider_id: string | null
  onboarding_completed_at: string | null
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
  status: 'invited' | 'active' | 'suspended'
  joined_at: string | null
  suspended_at: string | null
  created_at: string
}

export interface WorkspaceDomain {
  id: string
  workspace_id: string
  domain: string
  verify_token: string | null
  /** Membership is only granted once this is set. */
  verified_at: string | null
  auto_join: boolean
  created_at: string
}

export interface WorkspaceAuditEvent {
  id: string
  workspace_id: string
  actor_user_id: string | null
  event_type: string
  target_type: string | null
  target_id: string | null
  target_label: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface WorkspaceExternalShare {
  id: string
  document_id: string
  document_title: string
  email: string | null
  role: string
  kind: 'person' | 'link'
  created_at: string
}

export interface WorkspaceSettingsData {
  members: WorkspaceMember[]
  domains: WorkspaceDomain[]
  audit: WorkspaceAuditEvent[]
  externalShares: WorkspaceExternalShare[]
}

export interface WorkspaceSearchStatus {
  documentCount: number
  indexedDocumentCount: number
  pendingDocumentCount: number
  failedDocumentCount: number
  lastIndexedAt: string | null
  isReady: boolean
  isStale: boolean
}

export interface WorkspaceAskSource {
  citation: number
  documentId: string
  title: string
  url: string
  snippet: string
  score: number
}

export interface WorkspaceAskEntry {
  id: string | null
  question: string
  answer: string
  sources: WorkspaceAskSource[]
  mode: 'generated' | 'extractive'
  feedback: 'helpful' | 'not_helpful' | null
  createdAt: string
}

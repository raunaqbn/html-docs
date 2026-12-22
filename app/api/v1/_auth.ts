/**
 * Auth resolver for the v1 collaboration API.
 *
 * Every v1 route calls `resolveDocAuth` first. It resolves a request to
 * an authorization context against one document, supporting three modes:
 *
 *  1. Agent API key — `Authorization: Bearer hdk_…` (or `x-api-key`).
 *     The key is bound to a user account; the agent acts AS that user
 *     and may touch any doc the user owns or collaborates on. Actions
 *     are attributed to a named agent identity (default 'Agent', or the
 *     key's agent_name, overridable per request with `x-agent-name`).
 *  2. Device session — `Authorization: Bearer hds_…`. A login-derived
 *     credential minted by the browser-approval flow
 *     (app/api/v1/auth/device/*). Same access as an agent key, but a
 *     USER persona: actions are attributed to the account's own display
 *     name (`actorType: 'user'`), so desktop sync doesn't read like an
 *     agent or guest touched the doc.
 *  3. OAuth access token — a Supabase-issued user JWT presented as a bearer
 *     token. This is the credential used by remote MCP clients.
 *  4. Per-doc share token — `x-doc-token` header or `?token=`. Grants
 *     access to the single doc whose share_token / share_code matches.
 *
 * This is a plain module — not 'use server'. It is imported only by API
 * route handlers, which run server-side.
 */

import { after, type NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import {
  hashDeviceSecret,
  looksLikeDeviceSessionToken,
} from '@/lib/device-auth'
import {
  effectiveFolderAccessForDoc,
  folderRoleForUser,
  getFolderChain,
  folderChainGrantsLinkAccess,
} from '@/lib/access/folder-access'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'
import { hashOAuthSecret, oauthResource } from '@/lib/oauth-server'

type AdminClient = ReturnType<typeof createAdminClient>

/** Agent name length cap — it is attacker-controlled (header / key field). */
const MAX_AGENT_NAME_LEN = 60

export interface ApiDocument {
  id: string
  owner_id: string | null
  type: string | null
  html_content?: string
  updated_at?: string
  source_format?: string
  source_markdown?: string | null
  content_revision?: number
  region_sync_engine?: string
  editor_engine: 'regions' | 'structured' | null
  share_token: string | null
  share_code: string | null
  share_can_edit: boolean | null
  title: string | null
  visibility: string | null
  folder_id: string | null
  workspace_id: string | null
}

export type ApiAuthContext =
  | {
      ok: true
      /** 'doc-token' = per-doc share token; 'agent-key' = account key;
       *  'device-session' = login-derived desktop credential. */
      mode: 'doc-token' | 'agent-key' | 'device-session' | 'oauth'
      admin: AdminClient
      document: ApiDocument
      /** The credential owner's user id, or null for token auth. */
      userId: string | null
      /** Display identity for attributing comments / versions: an agent
       *  name for keys/tokens, the account's own name for device sessions. */
      agentName: string
      /** 'user' = attribute actions to the account itself (human persona);
       *  'agent' = attribute to a distinct agent identity. */
      actorType: 'agent' | 'user'
      /** Stable per-caller id for rate-limiting (never the raw secret). */
      credentialId: string
    }
  | { ok: false; status: number; error: string }

/** The identity an API action should be attributed to. */
export interface ApiActor {
  name: string
  userId: string | null
  type: 'agent' | 'user'
}

/** Pull the attribution actor out of a resolved auth context. */
export function apiActor(ctx: {
  agentName: string
  userId: string | null
  actorType: 'agent' | 'user'
}): ApiActor {
  return { name: ctx.agentName, userId: ctx.userId, type: ctx.actorType }
}

/** Sanitize an attacker-supplied agent name: trim, collapse, length-cap. */
function cleanAgentName(raw: string | null | undefined, fallback: string): string {
  const trimmed = (raw || '').replace(/\s+/g, ' ').trim()
  if (!trimmed) return fallback
  return trimmed.slice(0, MAX_AGENT_NAME_LEN)
}

function bearerToken(req: NextRequest): string {
  const auth = req.headers.get('authorization') || ''
  const m = auth.match(/^Bearer\s+(.+)$/i)
  if (m) return m[1].trim()
  return (req.headers.get('x-api-key') || '').trim()
}

function docToken(req: NextRequest): string {
  return (
    req.headers.get('x-doc-token')?.trim() ||
    req.nextUrl.searchParams.get('token')?.trim() ||
    ''
  )
}

/** The account-level principal behind a bearer credential. */
export type BearerPrincipal =
  | {
      ok: true
      userId: string
      /** Attribution display name (agent name, or the user's own name). */
      agentName: string
      actorType: 'agent' | 'user'
      credentialId: string
      /** Present only for first-party MCP OAuth tokens. */
      oauthScopes?: string[]
    }
  | { ok: false; status: number; error: string }

// Supabase builders are lazy: discarding a builder with `void` never
// executes it. Keep usage telemetry off the critical path and avoid writing
// on every poll. No credential, permission or revocation result is cached.
function recordUsage(
  table: 'device_sessions' | 'agent_api_keys' | 'oauth_tokens',
  row: { id: string; last_used_at: string | null },
) {
  const now = Date.now()
  if (row.last_used_at && now - Date.parse(row.last_used_at) < 300_000) return
  const id = row.id
  try {
    after(async () => {
      const { error } = await createAdminClient(AbortSignal.timeout(3000))
        .from(table).update({ last_used_at: new Date(now).toISOString() })
        .eq('id', id).or('last_used_at.is.null,last_used_at.lt.' + new Date(now - 300_000).toISOString())
      if (error) console.warn('[auth] usage timestamp unavailable', table, error.code)
    })
  } catch {
    // Outside a Next request (CLI / tests), there is no post-response hook.
  }
}

/**
 * Resolve a bearer credential (`hdk_…` agent key, `hds_…` device session,
 * or a Supabase OAuth/JWT access token) to its account-level principal.
 *
 * For device sessions the display identity is the account's own name
 * (users.display_name, falling back to the email local-part) and the
 * `x-agent-name` header is deliberately ignored — a logged-in device
 * always acts as its user.
 */
export async function resolveBearerPrincipal(
  admin: AdminClient,
  req: NextRequest,
  key: string,
): Promise<BearerPrincipal> {
  const headerAgentName = req.headers.get('x-agent-name')

  if (looksLikeDeviceSessionToken(key)) {
    const { data: session, error } = await admin
      .from('device_sessions')
      .select('id, user_id, revoked_at, last_used_at')
      .eq('token_hash', hashDeviceSecret(key))
      .maybeSingle()

    if (error) return { ok: false, status: 503, error: 'Credential lookup unavailable.' }
    if (!session || session.revoked_at) {
      return {
        ok: false,
        status: 403,
        error: 'Invalid or revoked device session. Sign in again from the desktop app.',
      }
    }

    recordUsage('device_sessions', session)

    const { data: profile } = await admin
      .from('users')
      .select('display_name, email')
      .eq('id', session.user_id)
      .maybeSingle()
    const displayName =
      profile?.display_name?.trim() ||
      profile?.email?.split('@')[0] ||
      'User'

    return {
      ok: true,
      userId: session.user_id,
      agentName: displayName.slice(0, MAX_AGENT_NAME_LEN),
      actorType: 'user',
      credentialId: `device:${session.id}`,
    }
  }

  if (key.startsWith('hdk_')) {
    const { data: keyRow, error } = await admin
      .from('agent_api_keys')
      .select('id, user_id, agent_name, revoked_at, last_used_at')
      .eq('key_hash', hashApiKey(key))
      .maybeSingle()

    if (error) return { ok: false, status: 503, error: 'Credential lookup unavailable.' }
    if (!keyRow || keyRow.revoked_at) {
      return { ok: false, status: 403, error: 'Invalid or revoked agent key.' }
    }

    recordUsage('agent_api_keys', keyRow)

    return {
      ok: true,
      userId: keyRow.user_id,
      agentName: cleanAgentName(headerAgentName, keyRow.agent_name || 'Agent'),
      actorType: 'agent',
      credentialId: `key:${keyRow.id}`,
    }
  }

  if (key.startsWith('hdoa_')) {
    const { data: tokenRow, error } = await admin
      .from('oauth_tokens')
      .select('id, user_id, resource, scope, access_expires_at, revoked_at, last_used_at')
      .eq('access_token_hash', hashOAuthSecret(key))
      .maybeSingle()
    if (error) return { ok: false, status: 503, error: 'Credential lookup unavailable.' }
    if (
      !tokenRow ||
      tokenRow.revoked_at ||
      tokenRow.resource !== oauthResource() ||
      new Date(tokenRow.access_expires_at).getTime() <= Date.now()
    ) {
      return { ok: false, status: 403, error: 'Invalid or expired OAuth access token.' }
    }
    recordUsage('oauth_tokens', tokenRow)
    const { data: profile } = await admin
      .from('users')
      .select('display_name, email')
      .eq('id', tokenRow.user_id)
      .maybeSingle()
    return {
      ok: true,
      userId: tokenRow.user_id,
      agentName: (
        profile?.display_name?.trim() ||
        profile?.email?.split('@')[0] ||
        'User'
      ).slice(0, MAX_AGENT_NAME_LEN),
      actorType: 'user',
      credentialId: `oauth:${tokenRow.id}`,
      oauthScopes: String(tokenRow.scope || '').split(/\s+/).filter(Boolean),
    }
  }

  // Supabase session/OAuth access tokens are regular user JWTs. getUser
  // validates the token with the Auth server instead of trusting decoded
  // claims, which also makes revocation and deleted users take effect.
  const { data: oauthData, error: oauthError } = await admin.auth.getUser(key)
  const oauthUser = oauthData.user
  if (oauthError || !oauthUser) {
    return { ok: false, status: 403, error: 'Invalid or expired bearer credential.' }
  }

  const { data: profile } = await admin
    .from('users')
    .select('display_name, email')
    .eq('id', oauthUser.id)
    .maybeSingle()
  const displayName =
    profile?.display_name?.trim() ||
    profile?.email?.split('@')[0] ||
    oauthUser.email?.split('@')[0] ||
    'User'

  return {
    ok: true,
    userId: oauthUser.id,
    agentName: displayName.slice(0, MAX_AGENT_NAME_LEN),
    actorType: 'user',
    credentialId: `oauth:${oauthUser.id}`,
  }
}

const DOC_COLUMNS =
  'id, owner_id, type, editor_engine, share_token, share_code, share_can_edit, title, visibility, folder_id, workspace_id'

/**
 * Resolve a request to an authorization context for one document.
 *
 * `need` is the access level the calling route requires — 'read' for
 * GETs, 'write' for mutations. Returns `{ ok: false, status, error }`
 * with the HTTP status the route should send on any failure.
 */
export async function resolveDocAuth(
  req: NextRequest,
  documentId: string,
  need: 'read' | 'write',
  options?: { content?: boolean; signal?: AbortSignal },
): Promise<ApiAuthContext> {
  const admin = createAdminClient(options?.signal)
  async function readDocument() {
    const columns = options?.content
      ? DOC_COLUMNS + ', html_content, updated_at, source_format, source_markdown, content_revision, region_sync_engine'
      : DOC_COLUMNS
    const load = (fields: string) => admin.from('documents').select(fields)
      .eq('id', documentId).maybeSingle()
    let result = await load(columns)
    if (options?.content && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
      // Legacy installations may predate Markdown / Yjs columns.
      result = await load('*')
    }
    if (result.error) throw result.error
    return result.data as unknown as ApiDocument | null
  }
  const key = bearerToken(req)
  const token = docToken(req)

  if (!key && !token) {
    return {
      ok: false,
      status: 401,
      error:
        'Missing credentials. Send an agent key as `Authorization: Bearer hdk_…` ' +
        'or a doc share token as the `x-doc-token` header / `?token=` query param.',
    }
  }

  const headerAgentName = req.headers.get('x-agent-name')

  // --- Mode 1: account credential — agent key or device session (takes
  // precedence when both a bearer credential and a doc token are present) ---
  if (key) {
    const principal = await resolveBearerPrincipal(admin, req, key)
    if (!principal.ok) return principal

    const doc = await readDocument()

    // 404 (not 403) for a doc the credential can't reach — don't leak existence.
    if (!doc) {
      return { ok: false, status: 404, error: 'Document not found.' }
    }

    const document = doc
    let authorized = document.owner_id === principal.userId

    if (!authorized) {
      // Fall back to an explicit collaborator grant.
      const { data: collab } = await admin
        .from('document_collaborators')
        .select('role')
        .eq('document_id', documentId)
        .eq('user_id', principal.userId)
        .maybeSingle()
      if (collab) {
        authorized =
          need === 'read' || collab.role === 'editor' || collab.role === 'admin'
      }
    }

    if (!authorized) {
      // Cascade: the credential's owner may reach this doc through a folder
      // shared with them (folder owner / collaborator).
      const fa = await effectiveFolderAccessForDoc(
        admin,
        { folder_id: document.folder_id },
        { userId: principal.userId },
      )
      authorized = need === 'read' ? fa.canView : fa.canEdit
    }

    if (!authorized && document.workspace_id) {
      // Cascade: the key's owner may reach this doc via workspace membership
      // (explicit member/admin, or a verified email domain). We need their
      // email for the domain/email match, so resolve it from the users table.
      const { data: keyUser } = await admin
        .from('users')
        .select('email')
        .eq('id', principal.userId)
        .maybeSingle()
      const wa = await effectiveWorkspaceAccessForDoc(
        admin,
        { workspace_id: document.workspace_id },
        {
          userId: principal.userId,
          email: keyUser?.email ?? null,
          allowServiceCredential: true,
        },
      )
      authorized = need === 'read' ? wa.canView : wa.canEdit
    }

    if (!authorized) {
      return { ok: false, status: 404, error: 'Document not found.' }
    }

    return {
      ok: true,
      mode:
        principal.actorType === 'agent'
          ? 'agent-key'
          : principal.credentialId.startsWith('oauth:')
            ? 'oauth'
            : 'device-session',
      admin,
      document,
      userId: principal.userId,
      agentName: principal.agentName,
      actorType: principal.actorType,
      credentialId: principal.credentialId,
    }
  }

  // --- Mode 2: per-doc share token ---
  const doc = await readDocument()

  if (!doc) {
    return { ok: false, status: 404, error: 'Document not found.' }
  }

  const document = doc
  if (document.visibility === 'private') {
    return { ok: false, status: 403, error: 'Link sharing is disabled for this document.' }
  }
  const tokenMatches =
    token === document.share_token || token === document.share_code
  if (!tokenMatches) {
    return { ok: false, status: 403, error: 'Invalid token for this document.' }
  }

  // A share token always grants read. For writes: anonymous docs (no
  // owner) treat the token as an edit grant — the same posture the
  // create/replace API has always had. For a human-owned doc, a token
  // write is allowed only when the owner has enabled link editing
  // (`share_can_edit`), so a view-only share link stays view-only.
  if (need === 'write' && document.owner_id != null && !document.share_can_edit) {
    return {
      ok: false,
      status: 403,
      error:
        'This document is shared read-only. The owner must enable link editing ' +
        '(share_can_edit) before it can be modified with a share token.',
    }
  }

  return {
    ok: true,
    mode: 'doc-token',
    admin,
    document,
    userId: null,
    agentName: cleanAgentName(headerAgentName, 'Agent'),
    actorType: 'agent',
    credentialId: `token:${document.id}`,
  }
}

export type AccountAuthContext =
  | {
      ok: true
      admin: AdminClient
      /** The credential's owner. */
      userId: string
      agentName: string
      actorType: 'agent' | 'user'
      oauthScopes?: string[]
      credentialId: string
    }
  | { ok: false; status: number; error: string }

/**
 * Resolve a request to an ACCOUNT-level context — no document.
 *
 * Used by endpoints that aren't scoped to one doc (account-wide webhook
 * registration, doc listing). Accepts an agent API key or a device
 * session; a per-doc share token can't grant account-wide scope.
 */
export async function resolveAccountAuth(
  req: NextRequest,
): Promise<AccountAuthContext> {
  const key = bearerToken(req)
  if (!key) {
    return {
      ok: false,
      status: 401,
      error:
        'This endpoint requires an account credential (Authorization: Bearer hdk_… or a device session).',
    }
  }

  const admin = createAdminClient()
  const principal = await resolveBearerPrincipal(admin, req, key)
  if (!principal.ok) return principal

  return {
    ok: true,
    admin,
    userId: principal.userId,
    agentName: principal.agentName,
    actorType: principal.actorType,
    credentialId: principal.credentialId,
    oauthScopes: principal.oauthScopes,
  }
}

// ── Folder auth ─────────────────────────────────────────────────────────

export interface ApiFolder {
  id: string
  owner_id: string | null
  parent_folder_id: string | null
  share_token: string | null
  share_code: string | null
  share_can_edit: boolean | null
  title: string | null
  visibility: string | null
}

export type FolderAuthContext =
  | {
      ok: true
      mode: 'folder-token' | 'agent-key' | 'device-session' | 'oauth'
      admin: AdminClient
      folder: ApiFolder
      userId: string | null
      agentName: string
      actorType: 'agent' | 'user'
      credentialId: string
    }
  | { ok: false; status: number; error: string }

const FOLDER_COLUMNS =
  'id, owner_id, parent_folder_id, share_token, share_code, share_can_edit, title, visibility'

/**
 * Resolve a request to an authorization context for one folder. Mirrors
 * resolveDocAuth: agent key (owner / folder-chain membership) or a folder
 * share token/code. `need` is 'read' or 'write'.
 */
export async function resolveFolderAuth(
  req: NextRequest,
  folderId: string,
  need: 'read' | 'write',
): Promise<FolderAuthContext> {
  const admin = createAdminClient()
  const key = bearerToken(req)
  const token = docToken(req)
  const headerAgentName = req.headers.get('x-agent-name')

  if (!key && !token) {
    return {
      ok: false,
      status: 401,
      error:
        'Missing credentials. Send an agent key as `Authorization: Bearer hdk_…` ' +
        'or a folder share token as the `x-doc-token` header / `?token=` query param.',
    }
  }

  const { data: folderRow } = await admin
    .from('folders')
    .select(FOLDER_COLUMNS)
    .eq('id', folderId)
    .maybeSingle()
  if (!folderRow) {
    return { ok: false, status: 404, error: 'Folder not found.' }
  }
  const folder = folderRow as ApiFolder

  // --- Mode 1: account credential (agent key or device session) ---
  if (key) {
    const principal = await resolveBearerPrincipal(admin, req, key)
    if (!principal.ok) return principal

    let authorized = folder.owner_id === principal.userId
    if (!authorized) {
      // Folder-chain membership (owner/collaborator of this or an ancestor).
      const role = await folderRoleForUser(admin, {
        userId: principal.userId,
        folderId,
      })
      authorized =
        !!role && (need === 'read' || role === 'editor' || role === 'admin')
    }
    if (!authorized) {
      return { ok: false, status: 404, error: 'Folder not found.' }
    }

    return {
      ok: true,
      mode:
        principal.actorType === 'agent'
          ? 'agent-key'
          : principal.credentialId.startsWith('oauth:')
            ? 'oauth'
            : 'device-session',
      admin,
      folder,
      userId: principal.userId,
      agentName: principal.agentName,
      actorType: principal.actorType,
      credentialId: principal.credentialId,
    }
  }

  // --- Mode 2: folder share token/code (this folder or an ancestor) ---
  const chain = await getFolderChain(admin, folderId)
  const link = folderChainGrantsLinkAccess(chain, token)
  if (!link.canView) {
    return { ok: false, status: 403, error: 'Invalid token for this folder.' }
  }
  if (need === 'write' && !link.canEdit) {
    return {
      ok: false,
      status: 403,
      error:
        'This folder is shared read-only. The owner must enable link editing ' +
        '(share_can_edit) before it can be modified with a share token.',
    }
  }

  return {
    ok: true,
    mode: 'folder-token',
    admin,
    folder,
    userId: null,
    agentName: cleanAgentName(headerAgentName, 'Agent'),
    actorType: 'agent',
    credentialId: `token:${folder.id}`,
  }
}

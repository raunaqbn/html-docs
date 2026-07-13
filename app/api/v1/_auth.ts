/**
 * Auth resolver for the v1 collaboration API.
 *
 * Every v1 route calls `resolveDocAuth` first. It resolves a request to
 * an authorization context against one document, supporting two modes:
 *
 *  1. Agent API key — `Authorization: Bearer hdk_…` (or `x-api-key`).
 *     The key is bound to a user account; the agent acts AS that user
 *     and may touch any doc the user owns or collaborates on.
 *  2. Per-doc share token — `x-doc-token` header or `?token=`. Grants
 *     access to the single doc whose share_token / share_code matches.
 *
 * Both modes carry a named agent identity (default 'Agent', or the
 * key's agent_name, overridable per request with `x-agent-name`) so
 * comments and versions made via the API are attributed to the agent.
 *
 * This is a plain module — not 'use server'. It is imported only by API
 * route handlers, which run server-side.
 */

import { NextRequest } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashApiKey } from '@/lib/agent-keys'
import {
  effectiveFolderAccessForDoc,
  folderRoleForUser,
  getFolderChain,
  folderChainGrantsLinkAccess,
} from '@/lib/access/folder-access'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'

type AdminClient = ReturnType<typeof createAdminClient>

/** Agent name length cap — it is attacker-controlled (header / key field). */
const MAX_AGENT_NAME_LEN = 60

export interface ApiDocument {
  id: string
  owner_id: string | null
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
      /** 'doc-token' = per-doc share token; 'agent-key' = account key. */
      mode: 'doc-token' | 'agent-key'
      admin: AdminClient
      document: ApiDocument
      /** The key owner's user id, or null for token auth. */
      userId: string | null
      /** Named agent identity for attributing comments / versions. */
      agentName: string
      /** Stable per-caller id for rate-limiting (never the raw secret). */
      credentialId: string
    }
  | { ok: false; status: number; error: string }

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

const DOC_COLUMNS = 'id, owner_id, share_token, share_code, share_can_edit, title, visibility, folder_id, workspace_id'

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
): Promise<ApiAuthContext> {
  const admin = createAdminClient()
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

  // --- Mode 1: agent API key (takes precedence when both are present) ---
  if (key) {
    const { data: keyRow } = await admin
      .from('agent_api_keys')
      .select('id, user_id, agent_name, revoked_at')
      .eq('key_hash', hashApiKey(key))
      .maybeSingle()

    if (!keyRow || keyRow.revoked_at) {
      return { ok: false, status: 403, error: 'Invalid or revoked agent key.' }
    }

    // Best-effort usage timestamp — never blocks the request.
    void admin
      .from('agent_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id)

    const { data: doc } = await admin
      .from('documents')
      .select(DOC_COLUMNS)
      .eq('id', documentId)
      .maybeSingle()

    // 404 (not 403) for a doc the key can't reach — don't leak existence.
    if (!doc) {
      return { ok: false, status: 404, error: 'Document not found.' }
    }

    const document = doc as ApiDocument
    let authorized = document.owner_id === keyRow.user_id

    if (!authorized) {
      // Fall back to an explicit collaborator grant.
      const { data: collab } = await admin
        .from('document_collaborators')
        .select('role')
        .eq('document_id', documentId)
        .eq('user_id', keyRow.user_id)
        .maybeSingle()
      if (collab) {
        authorized =
          need === 'read' || collab.role === 'editor' || collab.role === 'admin'
      }
    }

    if (!authorized) {
      // Cascade: the key's owner may reach this doc through a folder shared
      // with them (folder owner / collaborator).
      const fa = await effectiveFolderAccessForDoc(
        admin,
        { folder_id: document.folder_id },
        { userId: keyRow.user_id },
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
        .eq('id', keyRow.user_id)
        .maybeSingle()
      const wa = await effectiveWorkspaceAccessForDoc(
        admin,
        { workspace_id: document.workspace_id },
        { userId: keyRow.user_id, email: keyUser?.email ?? null },
      )
      authorized = need === 'read' ? wa.canView : wa.canEdit
    }

    if (!authorized) {
      return { ok: false, status: 404, error: 'Document not found.' }
    }

    return {
      ok: true,
      mode: 'agent-key',
      admin,
      document,
      userId: keyRow.user_id,
      agentName: cleanAgentName(headerAgentName, keyRow.agent_name || 'Agent'),
      credentialId: `key:${keyRow.id}`,
    }
  }

  // --- Mode 2: per-doc share token ---
  const { data: doc } = await admin
    .from('documents')
    .select(DOC_COLUMNS)
    .eq('id', documentId)
    .maybeSingle()

  if (!doc) {
    return { ok: false, status: 404, error: 'Document not found.' }
  }

  const document = doc as ApiDocument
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
    credentialId: `token:${document.id}`,
  }
}

export type AccountAuthContext =
  | {
      ok: true
      admin: AdminClient
      /** The agent key's owner. */
      userId: string
      agentName: string
      credentialId: string
    }
  | { ok: false; status: number; error: string }

/**
 * Resolve a request to an ACCOUNT-level context — no document.
 *
 * Used by endpoints that aren't scoped to one doc (account-wide webhook
 * registration). Only an agent API key is accepted; a per-doc share
 * token can't grant account-wide scope.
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
        'This endpoint requires an agent API key (Authorization: Bearer hdk_…).',
    }
  }

  const admin = createAdminClient()
  const { data: keyRow } = await admin
    .from('agent_api_keys')
    .select('id, user_id, agent_name, revoked_at')
    .eq('key_hash', hashApiKey(key))
    .maybeSingle()

  if (!keyRow || keyRow.revoked_at) {
    return { ok: false, status: 403, error: 'Invalid or revoked agent key.' }
  }

  void admin
    .from('agent_api_keys')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', keyRow.id)

  return {
    ok: true,
    admin,
    userId: keyRow.user_id,
    agentName: cleanAgentName(req.headers.get('x-agent-name'), keyRow.agent_name || 'Agent'),
    credentialId: `key:${keyRow.id}`,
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
      mode: 'folder-token' | 'agent-key'
      admin: AdminClient
      folder: ApiFolder
      userId: string | null
      agentName: string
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

  // --- Mode 1: agent API key ---
  if (key) {
    const { data: keyRow } = await admin
      .from('agent_api_keys')
      .select('id, user_id, agent_name, revoked_at')
      .eq('key_hash', hashApiKey(key))
      .maybeSingle()
    if (!keyRow || keyRow.revoked_at) {
      return { ok: false, status: 403, error: 'Invalid or revoked agent key.' }
    }
    void admin
      .from('agent_api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', keyRow.id)

    let authorized = folder.owner_id === keyRow.user_id
    if (!authorized) {
      // Folder-chain membership (owner/collaborator of this or an ancestor).
      const role = await folderRoleForUser(admin, {
        userId: keyRow.user_id,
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
      mode: 'agent-key',
      admin,
      folder,
      userId: keyRow.user_id,
      agentName: cleanAgentName(headerAgentName, keyRow.agent_name || 'Agent'),
      credentialId: `key:${keyRow.id}`,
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
    credentialId: `token:${folder.id}`,
  }
}

/**
 * Shared request helpers for the v1 collaboration API routes.
 */

import { NextRequest, NextResponse } from 'next/server'
import {
  resolveDocAuth,
  resolveFolderAuth,
  type ApiAuthContext,
  type FolderAuthContext,
} from './_auth'
import { checkRateLimit, pruneRateLimitBuckets } from '@/lib/rate-limit'

/** The success branch of an auth context — what a guarded route receives. */
export type ApiAuthOk = Extract<ApiAuthContext, { ok: true }>
/** The success branch of a folder auth context. */
export type FolderAuthOk = Extract<FolderAuthContext, { ok: true }>

/** Build a JSON error response. */
export function jsonError(status: number, message: string): NextResponse {
  return NextResponse.json({ error: message }, { status })
}

/**
 * Authorize + rate-limit a request against one document. Returns the auth
 * context on success, or a ready-to-return error `NextResponse`. Every v1
 * collaboration route calls this first:
 *
 *   const guard = await guardDocRequest(req, id, 'write')
 *   if ('error' in guard) return guard.error
 *   const { ctx } = guard
 */
export async function guardDocRequest(
  req: NextRequest,
  documentId: string,
  need: 'read' | 'write',
  options?: { content?: boolean; signal?: AbortSignal },
): Promise<{ ctx: ApiAuthOk } | { error: NextResponse }> {
  pruneRateLimitBuckets()

  const auth = await resolveDocAuth(req, documentId, need, options)
  if (!auth.ok) return { error: jsonError(auth.status, auth.error) }

  const rl = checkRateLimit(auth.credentialId, need)
  if (!rl.ok) {
    return {
      error: NextResponse.json(
        { error: 'Rate limit exceeded. Slow down and retry.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      ),
    }
  }
  return { ctx: auth }
}

/** Folder analogue of guardDocRequest — authorize + rate-limit against one folder. */
export async function guardFolderRequest(
  req: NextRequest,
  folderId: string,
  need: 'read' | 'write',
): Promise<{ ctx: FolderAuthOk } | { error: NextResponse }> {
  pruneRateLimitBuckets()

  const auth = await resolveFolderAuth(req, folderId, need)
  if (!auth.ok) return { error: jsonError(auth.status, auth.error) }

  const rl = checkRateLimit(auth.credentialId, need)
  if (!rl.ok) {
    return {
      error: NextResponse.json(
        { error: 'Rate limit exceeded. Slow down and retry.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } },
      ),
    }
  }
  return { ctx: auth }
}

import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'crypto'
import { importDocument } from '@/lib/actions/documents'
import { createAdminClient } from '@/lib/supabase/admin'
import { generateShareCode } from '@/lib/share-url'
import { parseDocPayload, buildDocUrl } from './_shared'

/**
 * Agent-facing document API.
 *
 * `POST /api/v1/docs` turns an HTML or markdown payload into a shareable,
 * unlisted HTML doc — no auth, no install. The created document is anonymous
 * (`owner_id` null, `visibility` 'unlisted'); `importDocument` takes that
 * branch on its own when called without an auth cookie.
 *
 * The response includes a `token` — the doc's secret share token. Hold onto
 * it: `PUT /api/v1/docs/:id` requires it to update the doc later.
 */

const USAGE = {
  description:
    'HTML Docs collaboration API — lets agents create, read, edit, comment ' +
    'on, and version documents alongside human collaborators.',
  auth: {
    'agent-key':
      'Account-level key. Send as `Authorization: Bearer hdk_…` (or the ' +
      '`x-api-key` header). Acts on every doc the key owner owns or ' +
      'collaborates on. Mint keys at /settings/api-keys.',
    'doc-token':
      'Per-doc share token. Send as the `x-doc-token` header or `?token=` ' +
      'query param. POST /api/v1/docs returns one. Writes to a human-owned ' +
      'doc also require the owner to have enabled link editing.',
    'agent-name':
      'Optional `x-agent-name` header — names the agent on comments and ' +
      'versions it creates (e.g. "Claude Code"). Defaults to the key name.',
  },
  endpoints: {
    'POST   /api/v1/docs': 'Create a doc from HTML/markdown. → { id, url, token }',
    'GET    /api/v1/docs/:id': 'Read a doc: title, html_content, regions, metadata.',
    'PUT    /api/v1/docs/:id': 'Replace a doc wholesale (PATCH is an alias).',
    'PATCH  /api/v1/docs/:id/regions/:regionKey':
      'Edit one region in place — preserves comment anchors.',
    'GET    /api/v1/docs/:id/comments': 'List comment threads (?resolved=, ?region_key=).',
    'POST   /api/v1/docs/:id/comments': 'Add a comment (root, region-, or text-anchored; or a reply).',
    'PATCH  /api/v1/docs/:id/comments/:commentId': 'Edit an agent-authored comment.',
    'DELETE /api/v1/docs/:id/comments/:commentId': 'Delete an agent-authored comment.',
    'POST   /api/v1/docs/:id/comments/:commentId/resolve': 'Resolve/unresolve a thread.',
    'GET    /api/v1/docs/:id/versions': 'List version history.',
    'POST   /api/v1/docs/:id/versions': 'Capture a (optionally named) version.',
    'POST   /api/v1/docs/:id/versions/:versionId/restore': 'Restore a previous version.',
  },
  notes: [
    'A PUT replaces the document and re-derives every region key, so comments ' +
      'anchored to the old content are orphaned — prefer PATCH .../regions/:key ' +
      'for targeted edits. Every API write snapshots the pre-update state to ' +
      'version history, so it stays restorable.',
    'Comments and versions created via the API are attributed to the agent and ' +
      'rendered distinctly from human contributions in the editor.',
  ],
  examples: [
    "curl -X POST <host>/api/v1/docs -H 'Content-Type: text/html' --data-binary @doc.html",
    "curl <host>/api/v1/docs/<id> -H 'x-doc-token: <token>'",
    "curl -X PATCH <host>/api/v1/docs/<id>/regions/<key> -H 'x-doc-token: <token>' -H 'Content-Type: application/json' -d '{\"content\":\"<p>New text</p>\"}'",
    "curl -X POST <host>/api/v1/docs/<id>/comments -H 'Authorization: Bearer hdk_…' -H 'Content-Type: application/json' -d '{\"content\":\"Looks great\",\"region_key\":\"region-abc\"}'",
  ],
}

export async function GET() {
  return NextResponse.json(USAGE)
}

export async function POST(req: NextRequest) {
  try {
    const payload = await parseDocPayload(req)
    if (!payload.ok) {
      return NextResponse.json({ error: payload.error }, { status: payload.status })
    }

    const doc = await importDocument(payload.html, payload.title)
    if (!doc?.id) {
      throw new Error('Document creation returned no id.')
    }

    // Anonymous imports land as 'unlisted' but without share metadata.
    // Mint a share_code (for the clean short /s/<code> link we hand
    // back) and a share_token (for the long /d/<id>?token=… fallback,
    // the /p presentation route, AND the PUT update endpoint's auth).
    let shareToken: string | null = doc.share_token ?? null
    let shareCode: string | null = doc.share_code ?? null
    const patch: { share_token?: string; share_code?: string } = {}
    if (!shareToken) {
      shareToken = randomUUID().slice(0, 8)
      patch.share_token = shareToken
    }
    if (!shareCode) {
      shareCode = generateShareCode()
      patch.share_code = shareCode
    }
    if (Object.keys(patch).length > 0) {
      const admin = createAdminClient()
      const { error } = await admin
        .from('documents')
        .update(patch)
        .eq('id', doc.id)
      if (error) {
        console.error('[v1/docs] share metadata update failed:', error)
        // Nothing persisted — fall back to whatever the doc already had.
        shareToken = doc.share_token ?? null
        shareCode = doc.share_code ?? null
      }
    }

    const url = buildDocUrl(req, doc.id, shareCode, shareToken)
    return NextResponse.json(
      { id: doc.id, url, token: shareToken },
      { status: 201 },
    )
  } catch (error) {
    console.error('[v1/docs] create failed:', error)
    const message = error instanceof Error ? error.message : 'Failed to create document.'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

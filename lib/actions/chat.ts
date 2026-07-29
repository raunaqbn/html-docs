'use server'

import * as cheerio from 'cheerio'
import { randomUUID } from 'crypto'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { createVersionAdmin } from '@/lib/versions-api-ops'
import { revalidatePath } from 'next/cache'
import {
  applyStructuralOp,
  regionContentContainsInvalidBlocks,
  sanitizeHtmlBlockContent,
} from '@html-docs/editor/mutations'
import { persistBlockMutationEffects } from '@/lib/block-api-ops'
import { reconcileRegionYjsOrDowngrade } from '@/lib/region-yjs'
import { bustDocumentCache } from '@/lib/actions/documents'
import {
  DocumentRevisionConflictError,
  fetchAllRegionsAdmin,
  replaceDocumentContent,
} from '@/lib/document-api-ops'

// Tags Docsmith is allowed to insert as new blocks. Anything outside
// this list collapses to <p> — keeps the model from injecting <script>
// or other surprises.
const ALLOWED_INSERT_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'ul',
  'ol',
  'li',
  'pre',
  'hr',
  // Container + table blocks let Docsmith insert design-system visuals
  // (inline-SVG / styled-box diagrams, callouts, metric groups) and tables.
  'div',
  'table',
])

const ALLOWED_REPLACEMENT_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'ul',
  'ol',
  'pre',
  'hr',
  'div',
  'table',
])

type DocsmithReplacementTag =
  | 'p'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'blockquote'
  | 'ul'
  | 'ol'
  | 'pre'
  | 'hr'
  | 'div'
  | 'table'

function newRegionKey(): string {
  return `region-${randomUUID().slice(0, 8)}`
}

async function createDocsmithRecoveryPoint(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  action: 'rewrite' | 'insert' | 'transform',
) {
  const label =
    action === 'transform'
      ? 'Recovery point before Docsmith document transformation'
      : action === 'rewrite'
      ? 'Recovery point before Docsmith rewrite'
      : 'Recovery point before Docsmith insertion'
  return createVersionAdmin(admin, documentId, {
    name: label,
    author: { name: 'Docsmith' },
    forceNew: true,
  })
}

function escapeDocumentText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

/**
 * Persisted chat history for the in-document AI panel ("Docsmith").
 *
 * Why these live in a server action and not in `/api/chat`: the
 * streaming route returns text/event-stream, not JSON; reading
 * historical messages on mount needs a normal RSC-friendly path.
 *
 * Authorization model: all writes happen via the admin client because
 * `ai_chat_messages` has no RLS (consistent with every other table —
 * see CLAUDE.md). Each entrypoint here gates on `auth.getUser()` so
 * an unauthenticated visitor can't read or wipe a private doc's
 * conversation. Anonymous public-doc chats are allowed; in that case
 * the row is written from `/api/chat` directly (no auth wall there).
 */

export type ChatMessageRow = {
  id: string
  document_id: string
  role: 'user' | 'assistant'
  content: string
  // Full UIMessage parts blob — required for proposeEdits tool calls
  // so the accept/reject cards survive a reload. JSON-shaped, but the
  // exact schema is owned by the Vercel AI SDK so we keep it `unknown`
  // and let the panel cast on the client.
  parts: unknown
  user_id: string | null
  created_at: string
}

export async function getChatMessages(
  documentId: string,
): Promise<ChatMessageRow[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('ai_chat_messages')
    .select('id, document_id, role, content, parts, user_id, created_at')
    .eq('document_id', documentId)
    .order('created_at', { ascending: true })
  if (error) {
    console.error('[chat] getChatMessages failed:', error)
    return []
  }
  return (data ?? []) as ChatMessageRow[]
}

/**
 * Wipe the doc's chat thread. Gated on a signed-in caller — we don't
 * let anonymous public-doc viewers blow away the conversation.
 */
export async function clearChatMessages(
  documentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()
  const { error } = await admin
    .from('ai_chat_messages')
    .delete()
    .eq('document_id', documentId)
  if (error) {
    console.error('[chat] clearChatMessages failed:', error)
    return { ok: false, error: 'Could not clear chat.' }
  }
  // The accept/reject resolutions point at tool calls in the messages
  // we just deleted — drop them too so they don't outlive the thread.
  const { error: resErr } = await admin
    .from('ai_chat_edit_resolutions')
    .delete()
    .eq('document_id', documentId)
  if (resErr) {
    console.error('[chat] clearChatMessages resolution cleanup failed:', resErr)
  }
  return { ok: true }
}

/**
 * Migrate chat messages from a creation-session ID to a real document ID.
 * Called when the user accepts a doc created from /chat — moves the
 * conversation so the document's Docsmith panel shows it.
 */
export async function migrateChatSession(
  fromSessionId: string,
  toDocumentId: string,
): Promise<void> {
  const admin = createAdminClient()
  const { error } = await admin
    .from('ai_chat_messages')
    .update({ document_id: toDocumentId })
    .eq('document_id', fromSessionId)
  if (error) {
    console.error('[chat] migrateChatSession failed:', error)
  }
}

/** Accepted / rejected tool-call ids for a document's chat thread. */
export type EditResolutions = {
  accepted: string[]
  rejected: string[]
}

/**
 * Load which Docsmith suggested-edit cards in this doc have already
 * been accepted or rejected. The panel uses this on mount to render
 * settled cards as "Applied" / "Dismissed" instead of pending — the
 * decision otherwise lived only in React state and was lost on reload.
 */
export async function getEditResolutions(
  documentId: string,
): Promise<EditResolutions> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('ai_chat_edit_resolutions')
    .select('tool_call_id, status')
    .eq('document_id', documentId)
  if (error) {
    console.error('[chat] getEditResolutions failed:', error)
    return { accepted: [], rejected: [] }
  }
  const accepted: string[] = []
  const rejected: string[] = []
  for (const row of data ?? []) {
    const r = row as { tool_call_id: string; status: string }
    if (r.status === 'accepted') accepted.push(r.tool_call_id)
    else if (r.status === 'rejected') rejected.push(r.tool_call_id)
  }
  return { accepted, rejected }
}

/**
 * Record that the user accepted or rejected a suggested-edit card.
 * Upsert on (document_id, tool_call_id) — a card can be re-decided
 * and the latest choice wins. Best-effort: the edit itself was
 * already applied by applyChatEdit / insertChatBlocks, so a failure
 * here only costs the persisted card state, never the document edit.
 */
export async function recordEditResolution(
  documentId: string,
  toolCallId: string,
  status: 'accepted' | 'rejected',
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const admin = createAdminClient()
  const { error } = await admin.from('ai_chat_edit_resolutions').upsert(
    {
      document_id: documentId,
      tool_call_id: toolCallId,
      status,
      resolved_by: user?.id ?? null,
      resolved_at: new Date().toISOString(),
    },
    { onConflict: 'document_id,tool_call_id' },
  )
  if (error) {
    console.error('[chat] recordEditResolution failed:', error)
  }
}

/**
 * Apply an edit the user accepted from a `proposeEdits` tool card.
 * The tool surface is "replace this region's content with that HTML",
 * so we just upsert the row. We use the admin client because RLS is
 * disabled across the project; auth gating happens here.
 *
 * Returns ok:false (not throwing) so the panel can surface the
 * failure without unmounting — accept/reject cards stay actionable.
 */
export async function applyChatEdit(
  documentId: string,
  regionKey: string,
  newContent: string,
  expectedContent?: string,
): Promise<
  | { ok: true; content: string; previousContent: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })
  if (!access.exists) {
    return { ok: false, error: 'Document not found.' }
  }
  if (!access.canEdit) {
    return { ok: false, error: 'You do not have permission to edit this document.' }
  }
  // Confirm the region exists on this doc before writing — defends
  // against a malformed tool call that names a region from another
  // document.
  const { data: existing, error: lookupErr } = await admin
    .from('editable_regions')
    .select('region_key, content')
    .eq('document_id', documentId)
    .eq('region_key', regionKey)
    .maybeSingle()
  if (lookupErr) {
    console.error('[chat] applyChatEdit lookup failed:', lookupErr)
    return { ok: false, error: 'Could not load region.' }
  }
  if (!existing) {
    return { ok: false, error: 'Region not found in this document.' }
  }
  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .maybeSingle()
  if (documentError || !document) {
    return { ok: false, error: 'Document not found.' }
  }
  if (
    expectedContent !== undefined &&
    existing.content !== expectedContent
  ) {
    return {
      ok: false,
      error: 'That block changed while Docsmith was reading it. Please try again.',
    }
  }
  let safeContent = ''
  try {
    safeContent = newContent.trim()
      ? sanitizeHtmlBlockContent(newContent)
      : ''
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'The proposed HTML could not be sanitized.',
    }
  }
  if (
    regionContentContainsInvalidBlocks(
      document.html_content,
      regionKey,
      safeContent,
    )
  ) {
    return {
      ok: false,
      error:
        'This rewrite contains multiple document blocks. Use a block insertion or block replacement so every paragraph remains editable.',
    }
  }
  if (safeContent === existing.content) {
    return {
      ok: true,
      content: safeContent,
      previousContent: existing.content,
    }
  }

  // A Docsmith mutation is never allowed to proceed without a durable,
  // named snapshot of the complete current document. This is deliberately
  // server-side and awaited: a tab crash, refresh, or failed client callback
  // cannot erase the recovery point.
  const recoveryVersion = await createDocsmithRecoveryPoint(
    admin,
    documentId,
    'rewrite',
  )
  if (!recoveryVersion) {
    return {
      ok: false,
      error:
        'Could not create a recovery point, so Docsmith made no changes.',
    }
  }

  const updateQuery = admin
    .from('editable_regions')
    .update({ content: safeContent, updated_at: new Date().toISOString() })
    .eq('document_id', documentId)
    .eq('region_key', regionKey)
    // Always compare-and-swap against what was snapshotted, including
    // accepted chat cards that did not provide expectedContent.
    .eq('content', existing.content)
  const { data: updatedRows, error: updateErr } =
    await updateQuery.select('region_key')
  if (updateErr) {
    console.error('[chat] applyChatEdit update failed:', updateErr)
    return { ok: false, error: 'Could not save edit.' }
  }
  if (!updatedRows?.length) {
    return {
      ok: false,
      error: 'That block changed while Docsmith was editing it. Please try again.',
    }
  }

  // Also bump the doc's updated_at so dashboards / sort orders move,
  // and bust the cached doc read.
  await admin
    .from('documents')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', documentId)

  await reconcileRegionYjsOrDowngrade(
    admin,
    documentId,
    'Docsmith region rewrite',
  )
  await bustDocumentCache(documentId)
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  return {
    ok: true,
    content: safeContent,
    previousContent: existing.content,
  }
}

/**
 * Replace one region with a real sequence of editable blocks.
 *
 * This is the safe drafting path for Docsmith voice mode. A complete draft
 * must never be stored as headings/paragraphs nested inside one editable
 * paragraph: browsers hoist that invalid markup out of the region and the
 * content becomes impossible to edit or comment on.
 */
export async function replaceChatRegionWithBlocks(
  documentId: string,
  regionKey: string,
  blocks: Array<{ tag: string; html: string }>,
  expectedContent?: string,
): Promise<
  | {
      ok: true
      insertedKeys: string[]
      previousHtml: string
      previousRegions: Array<{ region_key: string; content: string }>
      newHtml: string
      newRegions: Array<{ region_key: string; content: string }>
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }
  if (!blocks.length || blocks.length > 50) {
    return {
      ok: false,
      error: 'A block replacement requires between 1 and 50 blocks.',
    }
  }

  let safeBlocks: Array<{ tag: DocsmithReplacementTag; html: string }>
  try {
    safeBlocks = blocks.map((block) => {
      const requestedTag = block.tag.toLowerCase()
      const tag = (
        ALLOWED_REPLACEMENT_TAGS.has(requestedTag) ? requestedTag : 'p'
      ) as DocsmithReplacementTag
      return {
        tag,
        html: block.html.trim()
          ? sanitizeHtmlBlockContent(block.html)
          : '',
      }
    })
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'The replacement blocks could not be sanitized.',
    }
  }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
  })
  if (!access.exists) return { ok: false, error: 'Document not found.' }
  if (!access.canEdit) {
    return {
      ok: false,
      error: 'You do not have permission to edit this document.',
    }
  }

  const [{ data: document, error: documentError }, { data: existing, error: regionError }] =
    await Promise.all([
      admin
        .from('documents')
        .select('html_content')
        .eq('id', documentId)
        .maybeSingle(),
      admin
        .from('editable_regions')
        .select('content')
        .eq('document_id', documentId)
        .eq('region_key', regionKey)
        .maybeSingle(),
    ])
  if (documentError || !document) {
    return { ok: false, error: 'Document not found.' }
  }
  if (regionError || !existing) {
    return { ok: false, error: 'Region not found in this document.' }
  }
  if (
    expectedContent !== undefined &&
    existing.content !== expectedContent
  ) {
    return {
      ok: false,
      error: 'That block changed while Docsmith was reading it. Please try again.',
    }
  }

  const mutation = applyStructuralOp(document.html_content, {
    kind: 'replaceWithBlocks',
    regionKey,
    blocks: safeBlocks,
  })
  if (!mutation.ok) return { ok: false, error: mutation.error }

  const recoveryVersion = await createDocsmithRecoveryPoint(
    admin,
    documentId,
    'rewrite',
  )
  if (!recoveryVersion) {
    return {
      ok: false,
      error:
        'Could not create a recovery point, so Docsmith made no changes.',
    }
  }

  try {
    await persistBlockMutationEffects(
      admin,
      documentId,
      document.html_content,
      mutation,
    )
  } catch (error) {
    console.error('[chat] replaceChatRegionWithBlocks failed:', error)
    return {
      ok: false,
      error:
        error instanceof Error && /changed in another session/i.test(error.message)
          ? 'The document structure changed while Docsmith was editing. Please try again.'
          : 'Could not save the replacement blocks.',
    }
  }
  await reconcileRegionYjsOrDowngrade(
    admin,
    documentId,
    'Docsmith block replacement',
  )

  await bustDocumentCache(documentId)
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  return {
    ok: true,
    insertedKeys: Object.keys(mutation.insertRegions),
    previousHtml: document.html_content,
    previousRegions: [
      { region_key: regionKey, content: existing.content },
    ],
    newHtml: mutation.newHtml,
    newRegions: [
      ...Object.entries(mutation.updateRegions),
      ...Object.entries(mutation.insertRegions),
    ].map(([region_key, content]) => ({ region_key, content })),
  }
}

/**
 * Replace every block in a region document after an explicit host request.
 *
 * The replacement is rebuilt from semantic blocks and passed through the
 * normal parser, so headings, paragraphs, list items, table cells, and rich
 * visual leaves remain independently editable/commentable. A forced recovery
 * version is created before the revision-checked atomic replacement.
 */
export async function replaceChatDocumentWithBlocks(
  documentId: string,
  blocks: Array<{ tag: string; html: string }>,
  requestedTitle?: string,
): Promise<
  | {
      ok: true
      newHtml: string
      newRegions: Array<{ region_key: string; content: string }>
      revision: number | null
      recoveryVersionId: string
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }
  if (!Array.isArray(blocks) || blocks.length < 1 || blocks.length > 300) {
    return {
      ok: false,
      error: 'A whole-document transformation requires 1–300 blocks.',
    }
  }

  let safeBlocks: Array<{ tag: DocsmithReplacementTag; html: string }>
  try {
    safeBlocks = blocks.map((block) => {
      const requestedTag = String(block.tag || '').toLowerCase()
      const tag = (
        ALLOWED_REPLACEMENT_TAGS.has(requestedTag) ? requestedTag : 'p'
      ) as DocsmithReplacementTag
      return {
        tag,
        html:
          tag === 'hr' || !String(block.html || '').trim()
            ? ''
            : sanitizeHtmlBlockContent(String(block.html)),
      }
    })
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'The replacement blocks could not be sanitized.',
    }
  }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
  })
  if (!access.exists) return { ok: false, error: 'Document not found.' }
  if (!access.canEdit) {
    return {
      ok: false,
      error: 'You do not have permission to edit this document.',
    }
  }
  if (access.editorEngine !== 'regions') {
    return {
      ok: false,
      error: 'Use a structured replace_document command for this document.',
    }
  }

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('title, content_revision')
    .eq('id', documentId)
    .maybeSingle()
  if (documentError || !document) {
    return { ok: false, error: 'Document not found.' }
  }
  const revision = Number(document.content_revision)
  if (!Number.isSafeInteger(revision)) {
    return {
      ok: false,
      error:
        'Safe document replacement is unavailable until collaboration migrations are applied.',
    }
  }

  const title =
    requestedTitle?.trim().slice(0, 200) ||
    String(document.title || 'Untitled').trim() ||
    'Untitled'
  const body = safeBlocks
    .map(({ tag, html }) =>
      tag === 'hr' ? '<hr>' : `<${tag}>${html}</${tag}>`,
    )
    .join('\n')
  const source = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeDocumentText(title)}</title>
</head>
<body>
  <article data-blank-doc data-docsmith-transformed="true">${body}</article>
</body>
</html>`

  const recovery = await createDocsmithRecoveryPoint(
    admin,
    documentId,
    'transform',
  )
  if (!recovery) {
    return {
      ok: false,
      error:
        'Could not create a recovery point, so Docsmith made no changes.',
    }
  }

  try {
    const replaced = await replaceDocumentContent(
      admin,
      documentId,
      source,
      title,
      { expectedRevision: revision },
    )
    const [{ data: updated }, regions] = await Promise.all([
      admin
        .from('documents')
        .select('html_content')
        .eq('id', documentId)
        .maybeSingle(),
      fetchAllRegionsAdmin(admin, documentId),
    ])
    if (!updated) {
      return {
        ok: false,
        error: 'The document changed, but its refreshed state was unavailable.',
      }
    }
    await bustDocumentCache(documentId)
    revalidatePath(`/documents/${documentId}`)
    revalidatePath(`/d/${documentId}`)
    return {
      ok: true,
      newHtml: String(updated.html_content || ''),
      newRegions: regions,
      revision: replaced.revision,
      recoveryVersionId: String(recovery.id),
    }
  } catch (error) {
    if (error instanceof DocumentRevisionConflictError) {
      return {
        ok: false,
        error:
          'The document changed while Docsmith was rebuilding it. No replacement was applied.',
      }
    }
    console.error('[chat] replaceChatDocumentWithBlocks failed:', error)
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Could not replace the document.',
    }
  }
}

/**
 * Insert one or more new editable blocks immediately after an
 * anchor region. Mirror of the slash-menu / + button insert path
 * (`insertBlockAfter` in lib/actions/documents.ts), but accepts
 * arbitrary inner HTML per block — that's what Docsmith needs when
 * it's drafting paragraphs / headings / lists to add to the doc.
 *
 * The model picks the anchor regionKey by reading the keyed doc
 * representation in the chat system prompt. The accept/reject card
 * gates the insert so a bad regionKey just dismisses gracefully.
 */
export async function insertChatBlocks(
  documentId: string,
  anchorRegionKey: string,
  blocks: Array<{ tag: string; html: string }>,
): Promise<
  | {
      ok: true
      insertedKeys: string[]
      previousHtml: string
      newHtml: string
      newRegions: Array<{ region_key: string; content: string }>
    }
  | { ok: false; error: string }
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }
  if (!blocks?.length) return { ok: false, error: 'No blocks provided.' }
  let safeBlocks: Array<{ tag: string; html: string }>
  try {
    safeBlocks = blocks.map((block) => ({
      tag: block.tag,
      html: block.html.trim()
        ? sanitizeHtmlBlockContent(block.html)
        : '',
    }))
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'The proposed HTML could not be sanitized.',
    }
  }

  const admin = createAdminClient()
  const access = await resolveDocumentRealtimeAccess(admin, documentId, {
    userId: user.id,
    email: user.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })
  if (!access.exists) {
    return { ok: false, error: 'Document not found.' }
  }
  if (!access.canEdit) {
    return { ok: false, error: 'You do not have permission to edit this document.' }
  }
  const { data: doc, error: docErr } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .single()
  if (docErr || !doc?.html_content) {
    return { ok: false, error: 'Document not found.' }
  }

  const $ = cheerio.load(doc.html_content, { xml: false })
  const anchor = $(`[data-editable-region="${anchorRegionKey}"]`).first()
  if (anchor.length === 0) {
    return { ok: false, error: 'Anchor region not found in document.' }
  }

  // Insert in reverse order so each `after()` lands the next block
  // directly after the anchor (preserving the array order in the DOM).
  const insertedKeys: string[] = []
  const rows: Array<{ document_id: string; region_key: string; content: string }> = []
  for (const block of safeBlocks) {
    const tag = ALLOWED_INSERT_TAGS.has(block.tag.toLowerCase())
      ? block.tag.toLowerCase()
      : 'p'
    const key = newRegionKey()
    insertedKeys.push(key)
    rows.push({ document_id: documentId, region_key: key, content: block.html })
  }
  // Build the chained insert as one HTML string so the order in the
  // DOM matches the order of `blocks` (insert directly after anchor
  // in original order).
  const fragment = insertedKeys
    .map((k, i) => {
      const tag = ALLOWED_INSERT_TAGS.has(safeBlocks[i].tag.toLowerCase())
        ? safeBlocks[i].tag.toLowerCase()
        : 'p'
      // hr is void — no content placeholder, and we don't want a
      // region row for it either.
      if (tag === 'hr') return `<hr data-editable-region="${k}" />`
      return `<${tag} data-editable-region="${k}">{{${k}}}</${tag}>`
    })
    .join('')
  anchor.after(fragment)

  const newHtml = $.html()
  const recoveryVersion = await createDocsmithRecoveryPoint(
    admin,
    documentId,
    'insert',
  )
  if (!recoveryVersion) {
    return {
      ok: false,
      error:
        'Could not create a recovery point, so Docsmith made no changes.',
    }
  }

  const { data: updatedDocuments, error: shellErr } = await admin
    .from('documents')
    .update({ html_content: newHtml, updated_at: new Date().toISOString() })
    .eq('id', documentId)
    .eq('html_content', doc.html_content)
    .select('id')
  if (shellErr) {
    console.error('[chat] insertChatBlocks shell update failed:', shellErr)
    return { ok: false, error: 'Could not save document shell.' }
  }
  if (!updatedDocuments?.length) {
    return {
      ok: false,
      error: 'The document structure changed while inserting. Please try again.',
    }
  }

  if (rows.length) {
    const { error: rowsErr } = await admin
      .from('editable_regions')
      .insert(rows)
    if (rowsErr) {
      console.error('[chat] insertChatBlocks rows insert failed:', rowsErr)
      // The shell write succeeded but its new rows did not. Roll the shell
      // back only if nobody changed it after us; the recovery version remains
      // available even if that compare-and-swap rollback cannot run.
      const { data: rolledBack, error: rollbackError } = await admin
        .from('documents')
        .update({
          html_content: doc.html_content,
          updated_at: new Date().toISOString(),
        })
        .eq('id', documentId)
        .eq('html_content', newHtml)
        .select('id')
      if (rollbackError || !rolledBack?.length) {
        console.error(
          '[chat] insertChatBlocks shell rollback failed:',
          rollbackError,
        )
      }
      return { ok: false, error: 'Could not save block content.' }
    }
  }

  await reconcileRegionYjsOrDowngrade(
    admin,
    documentId,
    'Docsmith block insertion',
  )
  await bustDocumentCache(documentId)
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  return {
    ok: true,
    insertedKeys,
    previousHtml: doc.html_content,
    newHtml,
    newRegions: rows.map((r) => ({
      region_key: r.region_key,
      content: r.content,
    })),
  }
}

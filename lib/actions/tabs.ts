'use server'

import { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import {
  createInitialStructuredProjection,
  getStructuredProjection,
} from '@/lib/structured-documents'

/**
 * Multi-tab documents (ported from meta_docs).
 *
 * A tab is a child document linked to its parent (root) via
 * `parent_document_id`. Switching tabs loads the child through the
 * existing document pipeline, so per-tab regions / comments / versions /
 * presence all work unchanged. This file owns the tab group: resolving
 * the root, listing tabs in order, and create/rename/delete/reorder.
 *
 * Authorization mirrors versions.ts — the owner, an editor collaborator,
 * or an admin may mutate; anyone who can view the root can list tabs.
 */

export interface DocumentTab {
  /** The tab's own document id (navigate here to open the tab). */
  id: string
  /** Display label — `tab_title` falling back to `title`. */
  title: string
  position: number
  /** True for the root document (the first, undeletable tab). */
  isRoot: boolean
}

function newRegionKey(): string {
  return `region-${randomUUID().slice(0, 8)}`
}

/** Resolve the caller + edit access to a document (owner / editor / admin). */
async function getEditAccess(documentId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false as const, error: 'Sign in to manage tabs.' }

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('id, owner_id, parent_document_id, title, visibility, editor_engine')
    .eq('id', documentId)
    .single()
  if (!doc) return { ok: false as const, error: 'Document not found.' }

  const realtimeAccess = await resolveDocumentRealtimeAccess(
    admin,
    documentId,
    {
      userId: user.id,
      email: user.email,
      isSystemAdmin: isAdmin(user),
      ssoProviderId: ssoProviderId(user),
    },
  )
  if (!realtimeAccess.canEdit) {
    return { ok: false as const, error: 'No edit access.' }
  }

  return { ok: true as const, admin, user, doc }
}

type AdminClient = ReturnType<typeof createAdminClient>

/** The root document id for any member of a tab group. */
function rootIdOf(doc: { id: string; parent_document_id: string | null }): string {
  return doc.parent_document_id ?? doc.id
}

/**
 * All tabs for the group `documentId` belongs to, root first then
 * children in `tab_position` order. A document with no children returns
 * a single-element list (just itself) — callers render no tab rail in
 * that case. Visible to anyone who can read the root.
 */
export async function getDocumentTabs(documentId: string): Promise<DocumentTab[]> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()

  const admin = createAdminClient()
  const { data: self } = await admin
    .from('documents')
    .select('id, owner_id, parent_document_id, title, visibility')
    .eq('id', documentId)
    .single()
  if (!self) return []

  const rootId = rootIdOf(self)

  const { data: root } = await admin
    .from('documents')
    .select('id, owner_id, parent_document_id, title, tab_title, tab_position, visibility')
    .eq('id', rootId)
    .single()
  if (!root) return []

  const access = await resolveDocumentRealtimeAccess(admin, rootId, {
    userId: user?.id,
    email: user?.email,
    isSystemAdmin: isAdmin(user),
    ssoProviderId: ssoProviderId(user),
  })
  if (!access.canView) return []

  const { data: children } = await admin
    .from('documents')
    .select('id, title, tab_title, tab_position')
    .eq('parent_document_id', rootId)
    .order('tab_position', { ascending: true })
    .order('created_at', { ascending: true })

  const tabs: DocumentTab[] = [
    {
      id: root.id,
      title: root.tab_title?.trim() || root.title || 'Untitled',
      position: 0,
      isRoot: true,
    },
    ...((children ?? []) as Array<{
      id: string
      title: string
      tab_title: string | null
      tab_position: number | null
    }>).map((c, i) => ({
      id: c.id,
      title: c.tab_title?.trim() || c.title || 'Untitled',
      position: c.tab_position ?? i + 1,
      isRoot: false,
    })),
  ]

  // A lone root means "no tabs" to the UI.
  return tabs.length > 1 ? tabs : [tabs[0]]
}

async function nextTabPosition(admin: AdminClient, rootId: string): Promise<number> {
  const { data } = await admin
    .from('documents')
    .select('tab_position')
    .eq('parent_document_id', rootId)
    .order('tab_position', { ascending: false })
    .limit(1)
  const max = data?.[0]?.tab_position
  return (typeof max === 'number' ? max : 0) + 1
}

/**
 * Create a new (blank) tab in `documentId`'s group. Returns the new tab's
 * document id to navigate to, or null on failure.
 */
export async function createTab(
  documentId: string,
  title?: string,
): Promise<{ id: string } | null> {
  const access = await getEditAccess(documentId)
  if (!access.ok) {
    console.error('[tabs] createTab access error:', access.error)
    return null
  }
  const { admin, doc } = access
  const rootId = rootIdOf(doc)
  const position = await nextTabPosition(admin, rootId)

  // New tabs inherit the canvas flavor of the tab the "+" was clicked
  // from (data-canvas="gdoc" on its shell). A beautified doc no longer
  // has data-blank-doc, so its new tabs correctly fall back to Notion.
  const { data: src } = await admin
    .from('documents')
    .select('html_content')
    .eq('id', documentId)
    .single()
  const inheritGdoc =
    /<article[^>]*\bdata-blank-doc\b[^>]*\bdata-canvas\s*=\s*["']gdoc["']/i.test(
      src?.html_content ?? '',
    )

  const isStructured = doc.editor_engine === 'structured'
  const { data: root } = await admin
    .from('documents')
    .select(
      'owner_id, visibility, share_can_edit, folder_id, workspace_id',
    )
    .eq('id', rootId)
    .single()
  if (!root) {
    console.error('[tabs] createTab root document not found')
    return null
  }
  const regionKey = newRegionKey()
  const shellHtml =
    `<article data-blank-doc="true"${inheritGdoc ? ' data-canvas="gdoc"' : ''}>` +
    `<p data-editable-region="${regionKey}">{{${regionKey}}}</p>` +
    `</article>`

  const { data: created, error: docError } = await admin
    .from('documents')
    .insert({
      owner_id: root.owner_id,
      title: title?.trim() || `Tab ${position + 1}`,
      tab_title: title?.trim() || `Tab ${position + 1}`,
      html_content: isStructured ? '' : shellHtml,
      visibility: root.visibility,
      share_can_edit: root.share_can_edit,
      folder_id: root.folder_id,
      workspace_id: root.workspace_id,
      is_blank: true,
      editor_engine: isStructured ? 'structured' : 'regions',
      parent_document_id: rootId,
      tab_position: position,
    })
    .select('id')
    .single()

  if (docError || !created) {
    console.error('[tabs] createTab insert error:', docError)
    return null
  }

  if (isStructured) {
    try {
      const parentProjection = await getStructuredProjection(documentId, admin)
      await createInitialStructuredProjection({
        documentId: created.id,
        title: title?.trim() || `Tab ${position + 1}`,
        admin,
        theme: parentProjection?.theme,
      })
    } catch (projectionError) {
      await admin.from('documents').delete().eq('id', created.id)
      console.error('[tabs] create structured projection error:', projectionError)
      return null
    }

    revalidatePath(`/documents/${documentId}`)
    return { id: created.id }
  }

  const { error: regionError } = await admin.from('editable_regions').insert({
    document_id: created.id,
    region_key: regionKey,
    content: '',
  })
  if (regionError) {
    await admin.from('documents').delete().eq('id', created.id)
    console.error('[tabs] createTab region error:', regionError)
    return null
  }

  revalidatePath(`/documents/${documentId}`)
  return { id: created.id }
}

/**
 * Move an existing document into `rootId`'s tab group, appended last.
 *
 * Bulk import (lib/bulk-import.ts) uses this: each file is imported as a
 * normal document through the usual pipeline, then joined to the group. The
 * child inherits the root's sharing and filing so the group reads as one
 * document everywhere it's listed.
 */
export async function attachDocumentAsTab(
  childId: string,
  rootId: string,
  tabTitle?: string,
): Promise<boolean> {
  if (childId === rootId) return false

  // Edit access to both ends: the group being joined and the document moving.
  const rootAccess = await getEditAccess(rootId)
  if (!rootAccess.ok) {
    console.error('[tabs] attachDocumentAsTab root access error:', rootAccess.error)
    return false
  }
  const childAccess = await getEditAccess(childId)
  if (!childAccess.ok) {
    console.error('[tabs] attachDocumentAsTab child access error:', childAccess.error)
    return false
  }
  const { admin } = childAccess

  // Tab groups are one level deep: only a real root can host tabs, and a
  // document that already hosts tabs of its own can't become one.
  if (rootAccess.doc.parent_document_id) {
    console.error('[tabs] attachDocumentAsTab: target is itself a tab')
    return false
  }
  if (childAccess.doc.parent_document_id) {
    console.error('[tabs] attachDocumentAsTab: document is already a tab')
    return false
  }
  const { count: childTabs } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('parent_document_id', childId)
  if (childTabs) {
    console.error('[tabs] attachDocumentAsTab: document has tabs of its own')
    return false
  }

  const { data: root } = await admin
    .from('documents')
    .select('visibility, share_can_edit, folder_id, workspace_id')
    .eq('id', rootId)
    .single()
  if (!root) return false

  const position = await nextTabPosition(admin, rootId)
  const { error } = await admin
    .from('documents')
    .update({
      parent_document_id: rootId,
      tab_position: position,
      tab_title: tabTitle?.trim() || null,
      visibility: root.visibility,
      share_can_edit: root.share_can_edit,
      folder_id: root.folder_id,
      workspace_id: root.workspace_id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', childId)

  if (error) {
    console.error('[tabs] attachDocumentAsTab error:', error)
    return false
  }
  revalidatePath(`/documents/${rootId}`)
  return true
}

/** Rename a tab (updates `tab_title`). */
export async function renameTab(tabId: string, title: string): Promise<boolean> {
  const access = await getEditAccess(tabId)
  if (!access.ok) {
    console.error('[tabs] renameTab access error:', access.error)
    return false
  }
  const { admin } = access
  const { error } = await admin
    .from('documents')
    .update({ tab_title: title.trim() || null, updated_at: new Date().toISOString() })
    .eq('id', tabId)
  if (error) {
    console.error('[tabs] renameTab error:', error)
    return false
  }
  revalidatePath(`/documents/${tabId}`)
  return true
}

/**
 * Delete a tab. Refuses to delete the root document (that's "delete the
 * whole document", handled elsewhere). Returns the root id to navigate to
 * after a successful delete, or null on failure.
 */
export async function deleteTab(tabId: string): Promise<{ rootId: string } | null> {
  const access = await getEditAccess(tabId)
  if (!access.ok) {
    console.error('[tabs] deleteTab access error:', access.error)
    return null
  }
  const { admin, doc } = access
  if (!doc.parent_document_id) {
    // Root — not a deletable tab.
    return null
  }
  const rootId = doc.parent_document_id
  const { error } = await admin.from('documents').delete().eq('id', tabId)
  if (error) {
    console.error('[tabs] deleteTab error:', error)
    return null
  }
  revalidatePath(`/documents/${rootId}`)
  return { rootId }
}

/**
 * Reorder tabs. `orderedChildIds` is the desired order of the NON-root
 * tabs (root is always first). Positions are reassigned 1..n.
 */
export async function reorderTabs(
  rootId: string,
  orderedChildIds: string[],
): Promise<boolean> {
  const access = await getEditAccess(rootId)
  if (!access.ok) {
    console.error('[tabs] reorderTabs access error:', access.error)
    return false
  }
  const { admin, doc } = access
  // Only the root may define ordering of its children.
  const realRoot = rootIdOf(doc)

  for (let i = 0; i < orderedChildIds.length; i++) {
    await admin
      .from('documents')
      .update({ tab_position: i + 1 })
      .eq('id', orderedChildIds[i])
      .eq('parent_document_id', realRoot)
  }
  revalidatePath(`/documents/${realRoot}`)
  return true
}

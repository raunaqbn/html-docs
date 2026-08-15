'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { resolveServerActionDocumentAccess } from '@/lib/access/server-action-document-access'

/**
 * Standalone highlights — mark a passage as notable (with author attribution)
 * without opening a comment thread. See scripts/sql/highlights.sql.
 */

export interface Highlight {
  id: string
  region_key: string
  selected_text: string
  anchor_offset: number | null
  color: string
  user_id: string | null
  user_name: string | null
  created_at: string
  structured_node_id?: string | null
  structured_anchor?: Record<string, unknown> | null
}

function displayNameFor(user: {
  email?: string | null
  user_metadata?: Record<string, unknown>
} | null): string | null {
  const meta = user?.user_metadata
  return (
    (meta?.display_name as string | undefined) ||
    (meta?.full_name as string | undefined) ||
    (meta?.name as string | undefined) ||
    user?.email?.split('@')[0] ||
    null
  )
}

/** Create a highlight anchored to a selection. */
export async function createHighlight(
  documentId: string,
  regionKey: string,
  selectedText: string,
  anchorOffset?: number,
  structuredRange?: { from: number; to: number },
): Promise<{ ok: true; highlight: Highlight } | { ok: false; error: string }> {
  if (!selectedText.trim()) return { ok: false, error: 'Nothing selected.' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const authorization = await resolveServerActionDocumentAccess(documentId)
  if (!authorization.access.canView) {
    return { ok: false, error: 'You do not have access to this document.' }
  }
  const { admin } = authorization

  const insert: Record<string, unknown> = {
    document_id: documentId,
    region_key: regionKey,
    selected_text: selectedText,
    user_id: user?.id ?? null,
    user_name: displayNameFor(user),
  }
  if (typeof anchorOffset === 'number') insert.anchor_offset = anchorOffset
  const { data: document } = await admin
    .from('documents')
    .select('editor_engine')
    .eq('id', documentId)
    .maybeSingle()
  if (document?.editor_engine === 'structured') {
    insert.structured_node_id = regionKey
    insert.structured_anchor = {
      nodeId: regionKey,
      selectedText,
      from: structuredRange?.from,
      to: structuredRange?.to,
      detached: false,
    }
  }

  const { data, error } = await admin
    .from('highlights')
    .insert(insert)
    .select('*')
    .single()
  if (error || !data) {
    console.error('[highlights] create error:', error)
    return { ok: false, error: 'Failed to create highlight.' }
  }
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  return { ok: true, highlight: data as Highlight }
}

/** All highlights for a document, oldest first. */
export async function getHighlights(documentId: string): Promise<Highlight[]> {
  const authorization = await resolveServerActionDocumentAccess(documentId)
  if (!authorization.access.canView) return []
  const { admin } = authorization
  const { data, error } = await admin
    .from('highlights')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: true })
  if (error) {
    // Highlights are non-critical chrome — never surface a failure to the editor.
    console.error('[highlights] get error:', error)
    return []
  }
  return (data ?? []) as Highlight[]
}

/** Remove a highlight as its author or a document editor/manager. */
export async function deleteHighlight(
  documentId: string,
  highlightId: string,
): Promise<boolean> {
  const authorization = await resolveServerActionDocumentAccess(documentId)
  const { data: highlight } = await authorization.admin
    .from('highlights')
    .select('user_id')
    .eq('id', highlightId)
    .eq('document_id', documentId)
    .maybeSingle()
  const isAuthor =
    Boolean(authorization.user?.id) &&
    highlight?.user_id === authorization.user?.id
  if (!isAuthor && !authorization.access.canEdit) return false

  const { error } = await authorization.admin
    .from('highlights')
    .delete()
    .eq('id', highlightId)
    .eq('document_id', documentId)
  if (error) {
    console.error('[highlights] delete error:', error)
    return false
  }
  revalidatePath(`/documents/${documentId}`)
  revalidatePath(`/d/${documentId}`)
  return true
}

'use server'

/**
 * Server actions for Docsmith knowledge management.
 *
 * Two knowledge layers:
 *   • Document Knowledge — per-doc instructions (stored on documents.knowledge)
 *   • Account Knowledge — global writing rules (stored in account_knowledge table)
 *
 * Both are injected into the chat system prompt so the AI follows them
 * on every turn without the user having to repeat themselves.
 */

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'

// ── Document Knowledge ──────────────────────────────────────────────

/**
 * Get the knowledge/instructions for a document.
 */
export async function getDocumentKnowledge(
  documentId: string,
): Promise<string> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('knowledge')
    .eq('id', documentId)
    .maybeSingle()
  if (error) {
    console.error('[knowledge] getDocumentKnowledge failed:', error)
    return ''
  }
  return (data?.knowledge as string) ?? ''
}

/**
 * Save knowledge/instructions for a document. Auth-gated: only the
 * doc owner can set knowledge.
 */
export async function saveDocumentKnowledge(
  documentId: string,
  knowledge: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()

  // Verify ownership
  const { data: doc, error: lookupErr } = await admin
    .from('documents')
    .select('owner_id')
    .eq('id', documentId)
    .maybeSingle()
  if (lookupErr || !doc) {
    return { ok: false, error: 'Document not found.' }
  }
  if (doc.owner_id !== user.id) {
    return { ok: false, error: 'Only the document owner can edit knowledge.' }
  }

  const { error: updateErr } = await admin
    .from('documents')
    .update({
      knowledge: knowledge.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', documentId)
  if (updateErr) {
    console.error('[knowledge] saveDocumentKnowledge failed:', updateErr)
    return { ok: false, error: 'Could not save knowledge.' }
  }
  return { ok: true }
}

// ── Account Knowledge ───────────────────────────────────────────────

/**
 * Get the user's global writing rules.
 */
export async function getAccountKnowledge(): Promise<string> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return ''

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('account_knowledge')
    .select('content')
    .eq('user_id', user.id)
    .maybeSingle()
  if (error) {
    console.error('[knowledge] getAccountKnowledge failed:', error)
    return ''
  }
  return (data?.content as string) ?? ''
}

/**
 * Save the user's global writing rules. Upserts — creates the row
 * if it doesn't exist.
 */
export async function saveAccountKnowledge(
  content: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Not signed in.' }

  const admin = createAdminClient()
  const { error } = await admin.from('account_knowledge').upsert(
    {
      user_id: user.id,
      content: content.trim(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (error) {
    console.error('[knowledge] saveAccountKnowledge failed:', error)
    return { ok: false, error: 'Could not save account knowledge.' }
  }
  return { ok: true }
}

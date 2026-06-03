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
 *
 * Data access goes through `@/lib/db` (the adapter); auth still goes
 * through `@/lib/supabase/server` until the lib/auth adapter lands.
 */

import { db } from '@/lib/db'
import { createClient } from '@/lib/supabase/server'

// ── Document Knowledge ──────────────────────────────────────────────

/**
 * Get the knowledge/instructions for a document.
 */
export async function getDocumentKnowledge(
  documentId: string,
): Promise<string> {
  return db.documents.getKnowledge(documentId)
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

  const ownerId = await db.documents.getOwnerId(documentId)
  if (!ownerId) return { ok: false, error: 'Document not found.' }
  if (ownerId !== user.id) {
    return { ok: false, error: 'Only the document owner can edit knowledge.' }
  }

  try {
    await db.documents.updateKnowledge(documentId, knowledge)
    return { ok: true }
  } catch (e) {
    console.error('[knowledge] saveDocumentKnowledge failed:', e)
    return { ok: false, error: 'Could not save knowledge.' }
  }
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
  return db.accountKnowledge.get(user.id)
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

  try {
    await db.accountKnowledge.upsert(user.id, content)
    return { ok: true }
  } catch (e) {
    console.error('[knowledge] saveAccountKnowledge failed:', e)
    return { ok: false, error: 'Could not save account knowledge.' }
  }
}

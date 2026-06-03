/**
 * Public-build DB implementation: Supabase Postgres via the
 * service-role admin client.
 *
 * This is the ONLY place outside of lib/supabase/* itself that may
 * import from @supabase/*. The eventual goal is to fold the rest of
 * lib/supabase/ into this directory; for now we still import from
 * the existing locations so the migration can be incremental.
 */

import { createAdminClient } from '@/lib/supabase/admin'

import type {
  AccountKnowledgeOps,
  DBAdapter,
  DocumentsOps,
} from '../../types'

// Lazy factory — the env vars are checked at first call, not at
// module evaluation time. Avoids build-time crashes when SUPABASE_*
// isn't set (next build runs in environments without secrets).
const admin = () => createAdminClient()

const documents: DocumentsOps = {
  async getKnowledge(documentId) {
    const { data, error } = await admin()
      .from('documents')
      .select('knowledge')
      .eq('id', documentId)
      .maybeSingle()
    if (error) {
      console.error('[db.documents.getKnowledge]', error)
      return ''
    }
    return (data?.knowledge as string) ?? ''
  },

  async getOwnerId(documentId) {
    const { data, error } = await admin()
      .from('documents')
      .select('owner_id')
      .eq('id', documentId)
      .maybeSingle()
    if (error || !data) return null
    return (data.owner_id as string | null) ?? null
  },

  async updateKnowledge(documentId, knowledge) {
    const { error } = await admin()
      .from('documents')
      .update({
        knowledge: knowledge.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', documentId)
    if (error) {
      throw new Error(`db.documents.updateKnowledge: ${error.message}`)
    }
  },
}

const accountKnowledge: AccountKnowledgeOps = {
  async get(userId) {
    const { data, error } = await admin()
      .from('account_knowledge')
      .select('content')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) {
      console.error('[db.accountKnowledge.get]', error)
      return ''
    }
    return (data?.content as string) ?? ''
  },

  async upsert(userId, content) {
    const { error } = await admin()
      .from('account_knowledge')
      .upsert(
        {
          user_id: userId,
          content: content.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
    if (error) {
      throw new Error(`db.accountKnowledge.upsert: ${error.message}`)
    }
  },
}

export const db: DBAdapter = {
  documents,
  accountKnowledge,
}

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
import type { Document, EditableRegion } from '@/lib/types'

import type {
  AccountKnowledgeOps,
  DBAdapter,
  DocumentsOps,
  RegionsOps,
} from '../../types'

// Lazy factory — the env vars are checked at first call, not at
// module evaluation time. Avoids build-time crashes when SUPABASE_*
// isn't set (next build runs in environments without secrets).
const admin = () => createAdminClient()

// PostgREST caps a single response at 1000 rows by default; large docs
// (1500+ regions) silently truncate without paging. Mirrors the value
// from the previous fetchAllRegions helper in lib/actions/documents.ts.
const REGIONS_PAGE_SIZE = 1000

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

  async listByOwner(ownerId) {
    const { data, error } = await admin()
      .from('documents')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false })
    if (error) {
      console.error('[db.documents.listByOwner]', error)
      return []
    }
    return (data ?? []) as Document[]
  },

  async getById(documentId) {
    const { data, error } = await admin()
      .from('documents')
      .select('*')
      .eq('id', documentId)
      .maybeSingle()
    if (error) {
      console.error('[db.documents.getById]', error)
      return null
    }
    return (data as Document | null) ?? null
  },

  async getIdByShareCode(shareCode) {
    const { data, error } = await admin()
      .from('documents')
      .select('id')
      .eq('share_code', shareCode)
      .maybeSingle()
    if (error || !data) return null
    return (data.id as string | null) ?? null
  },

  async updateHtmlContent(documentId, htmlContent) {
    const { error } = await admin()
      .from('documents')
      .update({ html_content: htmlContent })
      .eq('id', documentId)
    if (error) {
      throw new Error(`db.documents.updateHtmlContent: ${error.message}`)
    }
  },
}

const regions: RegionsOps = {
  async listByDocument(documentId) {
    const all: EditableRegion[] = []
    let from = 0
    while (true) {
      const { data, error } = await admin()
        .from('editable_regions')
        .select('*')
        .eq('document_id', documentId)
        .order('region_key', { ascending: true })
        .range(from, from + REGIONS_PAGE_SIZE - 1)
      if (error) {
        throw new Error(`db.regions.listByDocument: ${error.message}`)
      }
      if (!data || data.length === 0) break
      all.push(...(data as EditableRegion[]))
      if (data.length < REGIONS_PAGE_SIZE) break
      from += REGIONS_PAGE_SIZE
    }
    return all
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
  regions,
  accountKnowledge,
}

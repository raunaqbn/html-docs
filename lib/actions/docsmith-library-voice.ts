'use server'

import { createClient } from '@/lib/supabase/server'
import { retrieve } from '@/lib/search/retrieve'
import { prepareDocsmithKnowledgeSources } from '@/lib/search/docsmith-knowledge'

export async function searchLibraryForVoice(query: string) {
  const normalized = query.trim()
  if (normalized.length < 2) {
    return { ok: false, error: 'Use a more specific search query.', sources: [] }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { ok: false, error: 'Sign in to search your document library.', sources: [] }
  }

  const hits = await retrieve({ kind: 'workspace', ownerId: user.id }, normalized, 12)
  return {
    ok: true,
    query: normalized,
    sources: prepareDocsmithKnowledgeSources(hits),
  }
}

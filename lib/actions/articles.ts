'use server'

import { createAdminClient } from '@/lib/supabase/admin'

export interface ArticleItem {
  id: string
  title: string
  html_content: string
  published_slug: string
  published_at: string
  updated_at: string
  owner_id: string | null
  article_tags: string[]
  author_name: string | null
  author_avatar: string | null
}

/**
 * Fetch all documents shared to the public Articles feed.
 * Uses the admin client — no auth required (this is a public page).
 * Results are ordered by published_at DESC.
 * Joins auth.users for author display info.
 */
export async function getArticles(limit = 50): Promise<ArticleItem[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('documents')
    .select('id, title, html_content, published_slug, published_at, updated_at, owner_id')
    .eq('shared_to_articles', true)
    .not('published_slug', 'is', null)
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('[articles] getArticles error:', error)
    return []
  }

  // article_tags + custom_author_name may not exist yet (pre-migration) — query separately
  let tagsMap = new Map<string, string[]>()
  let authorOverrides = new Map<string, string>()
  const docIds = (data ?? []).map((d: { id: string }) => d.id)
  if (docIds.length > 0) {
    const { data: metaData } = await admin
      .from('documents')
      .select('id, article_tags, custom_author_name')
      .in('id', docIds)
    if (metaData) {
      for (const row of metaData as Array<{ id: string; article_tags?: string[]; custom_author_name?: string | null }>) {
        if (row.article_tags) tagsMap.set(row.id, row.article_tags)
        if (row.custom_author_name) authorOverrides.set(row.id, row.custom_author_name)
      }
    }
  }

  const docs = (data ?? []) as Array<{
    id: string
    title: string
    html_content: string
    published_slug: string
    published_at: string
    updated_at: string
    owner_id: string | null
  }>

  // Fetch author info from auth.users for each unique owner.
  // Wrapped in try/catch — auth admin API may not be available in all
  // Supabase configurations; articles should still load without author info.
  const ownerIds = [...new Set(docs.map((d) => d.owner_id).filter(Boolean))] as string[]
  const authorMap = new Map<string, { name: string | null; avatar: string | null }>()

  try {
    for (const ownerId of ownerIds) {
      const { data: userData } = await admin.auth.admin.getUserById(ownerId)
      if (userData?.user) {
        const meta = userData.user.user_metadata ?? {}
        authorMap.set(ownerId, {
          name: meta.display_name || meta.full_name || meta.name || userData.user.email?.split('@')[0] || null,
          avatar: meta.avatar_url || meta.picture || null,
        })
      }
    }
  } catch (e) {
    console.error('[articles] author lookup failed (non-fatal):', e)
  }

  return docs.map((doc) => {
    const isAgentAuthor = !!authorOverrides.get(doc.id)
    return {
      ...doc,
      article_tags: tagsMap.get(doc.id) ?? [],
      author_name: authorOverrides.get(doc.id) || (doc.owner_id ? authorMap.get(doc.owner_id)?.name ?? null : null),
      // Don't leak the human owner's avatar for agent-published articles
      author_avatar: isAgentAuthor ? null : (doc.owner_id ? authorMap.get(doc.owner_id)?.avatar ?? null : null),
    }
  })
}

// Pure helpers (extractDescription, estimateReadingTime, etc.) live in
// lib/article-utils.ts — kept outside 'use server' so they don't
// need to be async.

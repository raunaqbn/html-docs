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
    .select('id, title, html_content, published_slug, published_at, updated_at, owner_id, article_tags')
    .eq('shared_to_articles', true)
    .not('published_slug', 'is', null)
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('[articles] getArticles error:', error)
    return []
  }

  const docs = (data ?? []) as Array<{
    id: string
    title: string
    html_content: string
    published_slug: string
    published_at: string
    updated_at: string
    owner_id: string | null
    article_tags?: string[]
  }>

  // Fetch author info from auth.users for each unique owner
  const ownerIds = [...new Set(docs.map((d) => d.owner_id).filter(Boolean))] as string[]
  const authorMap = new Map<string, { name: string | null; avatar: string | null }>()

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

  return docs.map((doc) => ({
    ...doc,
    article_tags: doc.article_tags ?? [],
    author_name: doc.owner_id ? authorMap.get(doc.owner_id)?.name ?? null : null,
    author_avatar: doc.owner_id ? authorMap.get(doc.owner_id)?.avatar ?? null : null,
  }))
}

// Pure helpers (extractDescription, estimateReadingTime, etc.) live in
// lib/article-utils.ts — kept outside 'use server' so they don't
// need to be async.

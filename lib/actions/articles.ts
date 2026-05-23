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
}

/**
 * Fetch all documents shared to the public Articles feed.
 * Uses the admin client — no auth required (this is a public page).
 * Results are ordered by published_at DESC.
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
  return (data ?? []) as ArticleItem[]
}

// Pure helpers (extractDescription, estimateReadingTime) live in
// lib/article-utils.ts — kept outside 'use server' so they don't
// need to be async.

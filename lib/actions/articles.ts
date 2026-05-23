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

/**
 * Extract a plain-text description from HTML content.
 * Strips all tags, collapses whitespace, truncates to maxLen.
 */
export function extractDescription(html: string, maxLen = 160): string {
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (text.length <= maxLen) return text
  // Break at last word boundary before maxLen
  const truncated = text.slice(0, maxLen)
  const lastSpace = truncated.lastIndexOf(' ')
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated) + '…'
}

/**
 * Estimate reading time from HTML content (assumes ~200 wpm).
 */
export function estimateReadingTime(html: string): number {
  const text = html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 200))
}

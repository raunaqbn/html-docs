'use server'

import { sql } from '@/lib/db'
import { revalidatePath } from 'next/cache'

// Mock user ID for development
const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'

export interface Comment {
  id: string
  document_id: string
  region_key: string
  thread_id: string | null
  parent_id: string | null
  author_id: string
  author_name: string
  author_email: string
  content: string
  resolved: boolean
  created_at: string
  updated_at: string
  selected_text?: string | null
  replies?: Comment[]
}

/**
 * Get all comments for a document
 */
export async function getDocumentComments(documentId: string): Promise<Comment[]> {
  const comments = await sql`
    SELECT 
      c.id,
      c.document_id,
      c.region_key,
      c.thread_id,
      c.parent_id,
      c.author_id,
      COALESCE(u.name, 'Unknown User') as author_name,
      COALESCE(u.email, '') as author_email,
      c.content,
      c.resolved,
      c.created_at,
      c.updated_at,
      c.selected_text
    FROM document_comments c
    LEFT JOIN users u ON c.author_id = u.id
    WHERE c.document_id = ${documentId}::uuid
    ORDER BY c.created_at ASC
  `
  
  // Build comment tree
  const commentMap = new Map<string, Comment>()
  const rootComments: Comment[] = []
  
  for (const row of comments) {
    const comment: Comment = {
      id: row.id,
      document_id: row.document_id,
      region_key: row.region_key,
      thread_id: row.thread_id,
      parent_id: row.parent_id,
      author_id: row.author_id,
      author_name: row.author_name,
      author_email: row.author_email,
      content: row.content,
      resolved: row.resolved,
      created_at: row.created_at,
      updated_at: row.updated_at,
      selected_text: row.selected_text,
      replies: []
    }
    commentMap.set(comment.id, comment)
  }
  
  for (const comment of commentMap.values()) {
    if (comment.parent_id && commentMap.has(comment.parent_id)) {
      commentMap.get(comment.parent_id)!.replies!.push(comment)
    } else if (!comment.parent_id) {
      rootComments.push(comment)
    }
  }
  
  return rootComments
}

/**
 * Get comments for a specific region
 */
export async function getRegionComments(documentId: string, regionKey: string): Promise<Comment[]> {
  const allComments = await getDocumentComments(documentId)
  return allComments.filter(c => c.region_key === regionKey)
}

/**
 * Create a new comment
 */
export async function createComment(
  documentId: string,
  regionKey: string,
  content: string,
  parentId?: string,
  selectedText?: string
): Promise<Comment | null> {
  const threadId = parentId 
    ? (await sql`SELECT COALESCE(thread_id, id) as tid FROM document_comments WHERE id = ${parentId}::uuid`)[0]?.tid
    : null
  
  const result = await sql`
    INSERT INTO document_comments (document_id, region_key, thread_id, parent_id, author_id, content, selected_text)
    VALUES (
      ${documentId}::uuid, 
      ${regionKey}, 
      ${threadId ? threadId : null}::uuid,
      ${parentId || null}::uuid, 
      ${MOCK_USER_ID}::uuid, 
      ${content},
      ${selectedText || null}
    )
    RETURNING id, document_id, region_key, thread_id, parent_id, author_id, content, resolved, created_at, updated_at, selected_text
  `
  
  if (result.length === 0) return null
  
  revalidatePath(`/documents/${documentId}`)
  
  return {
    ...result[0],
    author_name: 'Test User',
    author_email: 'test@example.com',
    replies: []
  } as Comment
}

/**
 * Update a comment
 */
export async function updateComment(commentId: string, content: string): Promise<boolean> {
  const result = await sql`
    UPDATE document_comments 
    SET content = ${content}, updated_at = NOW()
    WHERE id = ${commentId}::uuid AND author_id = ${MOCK_USER_ID}::uuid
    RETURNING id
  `
  
  return result.length > 0
}

/**
 * Delete a comment
 */
export async function deleteComment(commentId: string): Promise<boolean> {
  const result = await sql`
    DELETE FROM document_comments 
    WHERE id = ${commentId}::uuid AND author_id = ${MOCK_USER_ID}::uuid
    RETURNING id
  `
  
  return result.length > 0
}

/**
 * Resolve or unresolve a comment thread
 */
export async function toggleCommentResolved(commentId: string): Promise<boolean> {
  const result = await sql`
    UPDATE document_comments 
    SET resolved = NOT resolved, updated_at = NOW()
    WHERE id = ${commentId}::uuid
    RETURNING resolved
  `
  
  return result.length > 0
}

/**
 * Get comment count by region for a document
 */
export async function getCommentCountsByRegion(documentId: string): Promise<Record<string, number>> {
  const counts = await sql`
    SELECT region_key, COUNT(*) as count
    FROM document_comments
    WHERE document_id = ${documentId}::uuid AND parent_id IS NULL
    GROUP BY region_key
  `
  
  return counts.reduce((acc, row) => {
    acc[row.region_key] = parseInt(row.count)
    return acc
  }, {} as Record<string, number>)
}

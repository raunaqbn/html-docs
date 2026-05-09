"use server"

import { sql } from "@/lib/db"
import { v4 as uuidv4 } from "uuid"

// Mock user ID for development - in production this would come from auth
const MOCK_USER_ID = "00000000-0000-0000-0000-000000000001"

export interface Comment {
  id: string
  document_id: string
  region_key: string
  thread_id: string
  parent_id: string | null
  user_id: string
  content: string
  resolved: boolean
  created_at: string
  updated_at: string
  user_name?: string
  user_email?: string
  replies?: Comment[]
}

export interface CommentThread {
  thread_id: string
  region_key: string
  resolved: boolean
  comments: Comment[]
}

/**
 * Get all comments for a document
 */
export async function getDocumentComments(documentId: string): Promise<CommentThread[]> {
  const comments = await sql`
    SELECT 
      c.*,
      u.name as user_name,
      u.email as user_email
    FROM comments c
    LEFT JOIN neon_auth."user" u ON c.user_id = u.id
    WHERE c.document_id = ${documentId}::uuid
    ORDER BY c.created_at ASC
  `
  
  // Group comments by thread
  const threadMap = new Map<string, CommentThread>()
  
  for (const comment of comments) {
    if (!threadMap.has(comment.thread_id)) {
      threadMap.set(comment.thread_id, {
        thread_id: comment.thread_id,
        region_key: comment.region_key,
        resolved: comment.resolved,
        comments: [],
      })
    }
    
    const thread = threadMap.get(comment.thread_id)!
    thread.comments.push({
      id: comment.id,
      document_id: comment.document_id,
      region_key: comment.region_key,
      thread_id: comment.thread_id,
      parent_id: comment.parent_id,
      user_id: comment.user_id,
      content: comment.content,
      resolved: comment.resolved,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      user_name: comment.user_name,
      user_email: comment.user_email,
    })
    
    // Update thread resolved status from root comment
    if (!comment.parent_id) {
      thread.resolved = comment.resolved
    }
  }
  
  return Array.from(threadMap.values())
}

/**
 * Get comments for a specific region
 */
export async function getRegionComments(documentId: string, regionKey: string): Promise<CommentThread[]> {
  const comments = await sql`
    SELECT 
      c.*,
      u.name as user_name,
      u.email as user_email
    FROM comments c
    LEFT JOIN neon_auth."user" u ON c.user_id = u.id
    WHERE c.document_id = ${documentId}::uuid
      AND c.region_key = ${regionKey}
    ORDER BY c.created_at ASC
  `
  
  // Group comments by thread
  const threadMap = new Map<string, CommentThread>()
  
  for (const comment of comments) {
    if (!threadMap.has(comment.thread_id)) {
      threadMap.set(comment.thread_id, {
        thread_id: comment.thread_id,
        region_key: comment.region_key,
        resolved: comment.resolved,
        comments: [],
      })
    }
    
    const thread = threadMap.get(comment.thread_id)!
    thread.comments.push({
      id: comment.id,
      document_id: comment.document_id,
      region_key: comment.region_key,
      thread_id: comment.thread_id,
      parent_id: comment.parent_id,
      user_id: comment.user_id,
      content: comment.content,
      resolved: comment.resolved,
      created_at: comment.created_at,
      updated_at: comment.updated_at,
      user_name: comment.user_name,
      user_email: comment.user_email,
    })
    
    if (!comment.parent_id) {
      thread.resolved = comment.resolved
    }
  }
  
  return Array.from(threadMap.values())
}

/**
 * Create a new comment thread
 */
export async function createComment(
  documentId: string,
  regionKey: string,
  content: string,
  parentId?: string,
  threadId?: string
): Promise<Comment> {
  const id = uuidv4()
  const newThreadId = threadId || uuidv4()
  
  const result = await sql`
    INSERT INTO comments (id, document_id, region_key, thread_id, parent_id, user_id, content)
    VALUES (
      ${id}::uuid, 
      ${documentId}::uuid, 
      ${regionKey}, 
      ${newThreadId}::uuid,
      ${parentId ? `${parentId}` : null}::uuid,
      ${MOCK_USER_ID}::uuid, 
      ${content}
    )
    RETURNING *
  `
  
  return result[0] as Comment
}

/**
 * Reply to a comment
 */
export async function replyToComment(
  documentId: string,
  threadId: string,
  parentId: string,
  content: string
): Promise<Comment> {
  // Get the parent comment to get the region key
  const parent = await sql`
    SELECT region_key FROM comments WHERE id = ${parentId}::uuid
  `
  
  if (parent.length === 0) {
    throw new Error("Parent comment not found")
  }
  
  return createComment(documentId, parent[0].region_key, content, parentId, threadId)
}

/**
 * Resolve a comment thread
 */
export async function resolveThread(threadId: string): Promise<void> {
  await sql`
    UPDATE comments
    SET resolved = true, updated_at = NOW()
    WHERE thread_id = ${threadId}::uuid
  `
}

/**
 * Unresolve a comment thread
 */
export async function unresolveThread(threadId: string): Promise<void> {
  await sql`
    UPDATE comments
    SET resolved = false, updated_at = NOW()
    WHERE thread_id = ${threadId}::uuid
  `
}

/**
 * Delete a comment (and all replies if it's a root comment)
 */
export async function deleteComment(commentId: string): Promise<void> {
  await sql`
    DELETE FROM comments WHERE id = ${commentId}::uuid OR parent_id = ${commentId}::uuid
  `
}

/**
 * Update a comment's content
 */
export async function updateComment(commentId: string, content: string): Promise<Comment> {
  const result = await sql`
    UPDATE comments
    SET content = ${content}, updated_at = NOW()
    WHERE id = ${commentId}::uuid
    RETURNING *
  `
  
  return result[0] as Comment
}

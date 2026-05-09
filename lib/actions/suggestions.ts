'use server'

import { sql } from '@/lib/db'
import { revalidatePath } from 'next/cache'
import { updateRegionContent } from './documents'

// Mock user ID for development
const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'

export interface Suggestion {
  id: string
  document_id: string
  region_key: string
  author_id: string
  author_name: string
  author_email: string
  original_content: string
  suggested_content: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  updated_at: string
}

/**
 * Get all suggestions for a document
 */
export async function getDocumentSuggestions(documentId: string): Promise<Suggestion[]> {
  const suggestions = await sql`
    SELECT 
      s.id,
      s.document_id,
      s.region_key,
      s.author_id,
      COALESCE(u.name, 'Unknown User') as author_name,
      COALESCE(u.email, '') as author_email,
      s.original_content,
      s.suggested_content,
      s.status,
      s.created_at,
      s.updated_at
    FROM document_suggestions s
    LEFT JOIN neon_auth."user" u ON s.author_id = u.id
    WHERE s.document_id = ${documentId}::uuid
    ORDER BY s.created_at DESC
  `
  
  return suggestions as Suggestion[]
}

/**
 * Get pending suggestions for a specific region
 */
export async function getRegionPendingSuggestions(
  documentId: string,
  regionKey: string
): Promise<Suggestion[]> {
  const suggestions = await sql`
    SELECT 
      s.id,
      s.document_id,
      s.region_key,
      s.author_id,
      COALESCE(u.name, 'Unknown User') as author_name,
      COALESCE(u.email, '') as author_email,
      s.original_content,
      s.suggested_content,
      s.status,
      s.created_at,
      s.updated_at
    FROM document_suggestions s
    LEFT JOIN neon_auth."user" u ON s.author_id = u.id
    WHERE s.document_id = ${documentId}::uuid
      AND s.region_key = ${regionKey}
      AND s.status = 'pending'
    ORDER BY s.created_at DESC
  `
  
  return suggestions as Suggestion[]
}

/**
 * Create a new suggestion
 */
export async function createSuggestion(
  documentId: string,
  regionKey: string,
  originalContent: string,
  suggestedContent: string
): Promise<Suggestion | null> {
  const result = await sql`
    INSERT INTO document_suggestions (document_id, region_key, author_id, original_content, suggested_content)
    VALUES (${documentId}::uuid, ${regionKey}, ${MOCK_USER_ID}::uuid, ${originalContent}, ${suggestedContent})
    RETURNING id, document_id, region_key, author_id, original_content, suggested_content, status, created_at, updated_at
  `
  
  if (result.length === 0) return null
  
  revalidatePath(`/documents/${documentId}`)
  
  return {
    ...result[0],
    author_name: 'Test User',
    author_email: 'test@example.com',
  } as Suggestion
}

/**
 * Accept a suggestion and apply it to the document
 */
export async function acceptSuggestion(suggestionId: string): Promise<boolean> {
  // Get the suggestion
  const suggestions = await sql`
    SELECT document_id, region_key, suggested_content
    FROM document_suggestions
    WHERE id = ${suggestionId}::uuid AND status = 'pending'
  `
  
  if (suggestions.length === 0) return false
  
  const suggestion = suggestions[0]
  
  // Update the region content
  const updated = await updateRegionContent(
    suggestion.document_id,
    suggestion.region_key,
    suggestion.suggested_content
  )
  
  if (!updated) return false
  
  // Mark suggestion as accepted
  await sql`
    UPDATE document_suggestions
    SET status = 'accepted', updated_at = NOW()
    WHERE id = ${suggestionId}::uuid
  `
  
  revalidatePath(`/documents/${suggestion.document_id}`)
  
  return true
}

/**
 * Reject a suggestion
 */
export async function rejectSuggestion(suggestionId: string): Promise<boolean> {
  const result = await sql`
    UPDATE document_suggestions
    SET status = 'rejected', updated_at = NOW()
    WHERE id = ${suggestionId}::uuid AND status = 'pending'
    RETURNING document_id
  `
  
  if (result.length > 0) {
    revalidatePath(`/documents/${result[0].document_id}`)
    return true
  }
  
  return false
}

/**
 * Get suggestion counts by status for a document
 */
export async function getSuggestionCounts(documentId: string): Promise<{
  pending: number
  accepted: number
  rejected: number
}> {
  const counts = await sql`
    SELECT status, COUNT(*) as count
    FROM document_suggestions
    WHERE document_id = ${documentId}::uuid
    GROUP BY status
  `
  
  const result = { pending: 0, accepted: 0, rejected: 0 }
  for (const row of counts) {
    result[row.status as keyof typeof result] = parseInt(row.count)
  }
  
  return result
}

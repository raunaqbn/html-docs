'use server'

import { sql } from '@/lib/db'
import { parseHtml, extractTitle, reconstructHtml } from '@/lib/html-parser'
import type { Document, EditableRegion, DocumentWithRegions } from '@/lib/types'

// For now, we'll use a mock user ID. In production, this would come from auth.
const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'

/**
 * Create a test user if it doesn't exist
 */
async function ensureTestUser() {
  try {
    // Check if user exists
    const existing = await sql`
      SELECT id FROM neon_auth."user" WHERE id = ${MOCK_USER_ID}::uuid
    `
    
    if (existing.length === 0) {
      // Create test user with proper column names (camelCase as per neon_auth schema)
      await sql`
        INSERT INTO neon_auth."user" (id, email, name, "emailVerified", "createdAt", "updatedAt")
        VALUES (${MOCK_USER_ID}::uuid, 'test@example.com', 'Test User', true, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING
      `
    }
  } catch (error) {
    // If neon_auth schema doesn't exist or has different structure, we'll handle it
    console.log('[v0] Note: neon_auth.user table not available:', error)
  }
}

/**
 * Import HTML and create a new document
 */
export async function importDocument(rawHtml: string, customTitle?: string) {
  await ensureTestUser()
  
  const { shellHtml, regions } = parseHtml(rawHtml)
  const title = customTitle || extractTitle(rawHtml)
  
  // Create the document
  const [document] = await sql`
    INSERT INTO documents (owner_id, title, shell_html)
    VALUES (${MOCK_USER_ID}::uuid, ${title}, ${shellHtml})
    RETURNING *
  ` as Document[]
  
  // Create editable regions
  for (const [regionKey, content] of Object.entries(regions)) {
    await sql`
      INSERT INTO editable_regions (document_id, region_key, content)
      VALUES (${document.id}::uuid, ${regionKey}, ${content})
    `
  }
  
  return document
}

/**
 * Get all documents for the current user
 */
export async function getDocuments() {
  await ensureTestUser()
  
  const documents = await sql`
    SELECT * FROM documents
    WHERE owner_id = ${MOCK_USER_ID}::uuid
    ORDER BY updated_at DESC
  ` as Document[]
  
  return documents
}

/**
 * Get a single document with its regions
 */
export async function getDocument(id: string): Promise<DocumentWithRegions | null> {
  const [document] = await sql`
    SELECT * FROM documents WHERE id = ${id}::uuid
  ` as Document[]
  
  if (!document) {
    return null
  }
  
  const regions = await sql`
    SELECT * FROM editable_regions
    WHERE document_id = ${id}::uuid
  ` as EditableRegion[]
  
  return {
    ...document,
    regions
  }
}

/**
 * Update a region's content
 */
export async function updateRegion(
  documentId: string, 
  regionKey: string, 
  content: string
) {
  await sql`
    UPDATE editable_regions
    SET content = ${content}, updated_at = NOW()
    WHERE document_id = ${documentId}::uuid AND region_key = ${regionKey}
  `
  
  await sql`
    UPDATE documents
    SET updated_at = NOW()
    WHERE id = ${documentId}::uuid
  `
  
  return { success: true }
}

/**
 * Get reconstructed HTML for a document
 */
export async function getRenderedHtml(id: string): Promise<string | null> {
  const doc = await getDocument(id)
  
  if (!doc) {
    return null
  }
  
  const regionsMap = doc.regions.reduce((acc, region) => {
    acc[region.region_key] = region.content
    return acc
  }, {} as Record<string, string>)
  
  return reconstructHtml(doc.shell_html, regionsMap)
}

/**
 * Delete a document
 */
export async function deleteDocument(id: string) {
  await sql`
    DELETE FROM documents WHERE id = ${id}::uuid AND owner_id = ${MOCK_USER_ID}::uuid
  `
  
  return { success: true }
}

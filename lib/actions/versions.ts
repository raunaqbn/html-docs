'use server'

import { sql } from '@/lib/db'
import { revalidatePath } from 'next/cache'

// Mock user ID for development
const MOCK_USER_ID = '00000000-0000-0000-0000-000000000001'

export interface DocumentVersion {
  id: string
  document_id: string
  version_number: number
  snapshot: {
    title: string
    shell_html: string
    regions: Array<{ region_key: string; content: string }>
  }
  created_by: string
  created_by_name: string
  created_at: string
}

/**
 * Get all versions for a document
 */
export async function getDocumentVersions(documentId: string): Promise<DocumentVersion[]> {
  const versions = await sql`
    SELECT 
      v.id,
      v.document_id,
      v.version_number,
      v.snapshot,
      v.created_by,
      COALESCE(u.name, 'Unknown User') as created_by_name,
      v.created_at
    FROM document_versions v
    LEFT JOIN neon_auth."user" u ON v.created_by = u.id
    WHERE v.document_id = ${documentId}::uuid
    ORDER BY v.version_number DESC
  `
  
  return versions as DocumentVersion[]
}

/**
 * Create a new version snapshot of the document
 */
export async function createVersion(documentId: string): Promise<DocumentVersion | null> {
  // Get the current document state
  const documents = await sql`
    SELECT id, title, shell_html
    FROM documents
    WHERE id = ${documentId}::uuid
  `
  
  if (documents.length === 0) return null
  
  const document = documents[0]
  
  // Get all regions
  const regions = await sql`
    SELECT region_key, content
    FROM editable_regions
    WHERE document_id = ${documentId}::uuid
  `
  
  // Get the next version number
  const versionResult = await sql`
    SELECT COALESCE(MAX(version_number), 0) + 1 as next_version
    FROM document_versions
    WHERE document_id = ${documentId}::uuid
  `
  
  const nextVersion = versionResult[0].next_version
  
  // Create the snapshot
  const snapshot = {
    title: document.title,
    shell_html: document.shell_html,
    regions: regions.map((r: { region_key: string; content: string }) => ({
      region_key: r.region_key,
      content: r.content,
    })),
  }
  
  const result = await sql`
    INSERT INTO document_versions (document_id, version_number, snapshot, created_by)
    VALUES (${documentId}::uuid, ${nextVersion}, ${JSON.stringify(snapshot)}::jsonb, ${MOCK_USER_ID}::uuid)
    RETURNING id, document_id, version_number, snapshot, created_by, created_at
  `
  
  if (result.length === 0) return null
  
  revalidatePath(`/documents/${documentId}`)
  
  return {
    ...result[0],
    created_by_name: 'Test User',
  } as DocumentVersion
}

/**
 * Restore a document to a specific version
 */
export async function restoreVersion(documentId: string, versionId: string): Promise<boolean> {
  // Get the version snapshot
  const versions = await sql`
    SELECT snapshot
    FROM document_versions
    WHERE id = ${versionId}::uuid AND document_id = ${documentId}::uuid
  `
  
  if (versions.length === 0) return false
  
  const snapshot = versions[0].snapshot as DocumentVersion['snapshot']
  
  // Update the document
  await sql`
    UPDATE documents
    SET title = ${snapshot.title}, shell_html = ${snapshot.shell_html}, updated_at = NOW()
    WHERE id = ${documentId}::uuid
  `
  
  // Delete existing regions
  await sql`
    DELETE FROM editable_regions
    WHERE document_id = ${documentId}::uuid
  `
  
  // Insert regions from snapshot
  for (const region of snapshot.regions) {
    await sql`
      INSERT INTO editable_regions (document_id, region_key, content)
      VALUES (${documentId}::uuid, ${region.region_key}, ${region.content})
    `
  }
  
  // Create a new version to record the restore
  await createVersion(documentId)
  
  revalidatePath(`/documents/${documentId}`)
  
  return true
}

/**
 * Delete a version (cannot delete the latest version)
 */
export async function deleteVersion(documentId: string, versionId: string): Promise<boolean> {
  // Check if this is the latest version
  const latest = await sql`
    SELECT id
    FROM document_versions
    WHERE document_id = ${documentId}::uuid
    ORDER BY version_number DESC
    LIMIT 1
  `
  
  if (latest.length > 0 && latest[0].id === versionId) {
    return false // Cannot delete the latest version
  }
  
  const result = await sql`
    DELETE FROM document_versions
    WHERE id = ${versionId}::uuid AND document_id = ${documentId}::uuid
    RETURNING id
  `
  
  revalidatePath(`/documents/${documentId}`)
  
  return result.length > 0
}

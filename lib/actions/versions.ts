'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { bustDocumentCache } from '@/lib/actions/documents'
import { revalidatePath } from 'next/cache'

export interface DocumentVersion {
  id: string
  document_id: string
  version_number: number
  snapshot: {
    title: string
    html_content: string
    regions: Array<{ region_key: string; content: string }>
  }
  created_by: string | null
  created_by_name: string
  created_at: string
}

const REGIONS_PAGE_SIZE = 1000
const REGIONS_INSERT_BATCH = 500

type SupabaseLike = { from: (table: string) => any }

async function fetchAllVersionRegions(
  client: SupabaseLike,
  documentId: string,
): Promise<Array<{ region_key: string; content: string }>> {
  const all: Array<{ region_key: string; content: string }> = []
  let from = 0

  while (true) {
    const { data, error } = await client
      .from('editable_regions')
      .select('region_key, content')
      .eq('document_id', documentId)
      .order('region_key', { ascending: true })
      .range(from, from + REGIONS_PAGE_SIZE - 1)

    if (error) throw error
    if (!data || data.length === 0) break

    all.push(...data)
    if (data.length < REGIONS_PAGE_SIZE) break
    from += REGIONS_PAGE_SIZE
  }

  return all
}

async function insertVersionRegions(
  client: SupabaseLike,
  rows: Array<{ document_id: string; region_key: string; content: string }>,
) {
  for (let i = 0; i < rows.length; i += REGIONS_INSERT_BATCH) {
    const { error } = await client
      .from('editable_regions')
      .insert(rows.slice(i, i + REGIONS_INSERT_BATCH))
    if (error) throw error
  }
}

async function getVersionAccess(documentId: string) {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()

  if (!user) {
    return { ok: false as const, error: 'Sign in to manage versions.' }
  }

  const admin = createAdminClient()
  const { data: document, error } = await admin
    .from('documents')
    .select('id, owner_id, title, html_content')
    .eq('id', documentId)
    .single()

  if (error || !document) {
    return { ok: false as const, error: 'Document not found.' }
  }

  if (isAdmin(user) || document.owner_id === user.id) {
    return { ok: true as const, admin, user, document }
  }

  const { data: collaborator } = await admin
    .from('document_collaborators')
    .select('id')
    .eq('document_id', documentId)
    .eq('user_id', user.id)
    .in('role', ['editor', 'admin'])
    .maybeSingle()

  if (!collaborator) {
    return { ok: false as const, error: 'You do not have edit access to this document.' }
  }

  return { ok: true as const, admin, user, document }
}

function displayNameForUser(user: { email?: string | null; user_metadata?: { display_name?: string } }) {
  return user.user_metadata?.display_name || user.email?.split('@')[0] || 'Anonymous'
}

/**
 * Get all versions for a document
 */
export async function getDocumentVersions(documentId: string): Promise<DocumentVersion[]> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Get versions access error:', access.error)
    return []
  }
  const { admin } = access
  
  const { data: versions, error } = await admin
    .from('document_versions')
    .select(`
      id,
      document_id,
      version_number,
      snapshot,
      created_by,
      created_at
    `)
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
  
  if (error || !versions) {
    console.error('[v0] Get versions error:', error)
    return []
  }

  const typedVersions = versions as Array<{
    id: string
    document_id: string
    version_number: number
    snapshot: DocumentVersion['snapshot']
    created_by: string | null
    created_at: string
  }>
  
  // Get user names for creators
  const userIds = typedVersions
    .map((v) => v.created_by)
    .filter((id): id is string => Boolean(id))
  let userMap: Record<string, string> = {}
  
  if (userIds.length > 0) {
    const { data: users } = await admin
      .from('users')
      .select('id, display_name, email')
      .in('id', userIds)
    
    if (users) {
      userMap = (users as Array<{ id: string; display_name?: string | null; email?: string | null }>).reduce((acc, u) => {
        acc[u.id] = u.display_name || u.email?.split('@')[0] || 'Unknown'
        return acc
      }, {} as Record<string, string>)
    }
  }
  
  return typedVersions.map((v) => ({
    ...v,
    created_by_name: v.created_by ? (userMap[v.created_by] || 'Unknown User') : 'Anonymous',
  })) as DocumentVersion[]
}

/**
 * Create a new version snapshot of the document
 */
export async function createVersion(documentId: string): Promise<DocumentVersion | null> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Create version access error:', access.error)
    return null
  }
  const { admin, user, document } = access
  
  let regions: Array<{ region_key: string; content: string }> = []
  try {
    regions = await fetchAllVersionRegions(admin, documentId)
  } catch (error) {
    console.error('[v0] Get regions for version error:', error)
    return null
  }
  
  // Get the next version number
  const { data: versionData, error: versionError } = await admin
    .from('document_versions')
    .select('version_number')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)

  if (versionError) {
    console.error('[v0] Get next version number error:', versionError)
    return null
  }
  
  const nextVersion = (versionData?.[0]?.version_number || 0) + 1
  
  // Create the snapshot
  const snapshot = {
    title: document.title,
    html_content: document.html_content,
    regions: regions.map(r => ({
      region_key: r.region_key,
      content: r.content,
    })),
  }
  
  const { data: newVersion, error: insertError } = await admin
    .from('document_versions')
    .insert({
      document_id: documentId,
      version_number: nextVersion,
      snapshot,
      created_by: user?.id || null,
    })
    .select()
    .single()
  
  if (insertError || !newVersion) {
    console.error('[v0] Create version error:', insertError)
    return null
  }
  
  revalidatePath(`/documents/${documentId}`)
  
  return {
    ...newVersion,
    created_by_name: displayNameForUser(user),
  } as DocumentVersion
}

/**
 * Restore a document to a specific version
 */
export async function restoreVersion(documentId: string, versionId: string): Promise<boolean> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Restore version access error:', access.error)
    return false
  }
  const { admin } = access
  await createVersion(documentId)
  
  // Get the version snapshot
  const { data: version, error: versionError } = await admin
    .from('document_versions')
    .select('snapshot')
    .eq('id', versionId)
    .eq('document_id', documentId)
    .single()
  
  if (versionError || !version) {
    console.error('[v0] Get version for restore error:', versionError)
    return false
  }
  
  const snapshot = version.snapshot as DocumentVersion['snapshot']
  
  // Update the document
  const { error: updateError } = await admin
    .from('documents')
    .update({ 
      title: snapshot.title, 
      html_content: snapshot.html_content, 
      updated_at: new Date().toISOString() 
    })
    .eq('id', documentId)
  
  if (updateError) {
    console.error('[v0] Update document for restore error:', updateError)
    return false
  }
  
  // Delete existing regions
  const { error: deleteError } = await admin
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  if (deleteError) {
    console.error('[v0] Delete regions for restore error:', deleteError)
    return false
  }
  
  // Insert regions from snapshot
  if (snapshot.regions.length > 0) {
    const regionInserts = snapshot.regions.map(r => ({
      document_id: documentId,
      region_key: r.region_key,
      content: r.content,
    }))
    
    try {
      await insertVersionRegions(admin, regionInserts)
    } catch (error) {
      console.error('[v0] Insert regions for restore error:', error)
      return false
    }
  }

  revalidatePath(`/documents/${documentId}`)
  await bustDocumentCache(documentId)
  
  return true
}

/**
 * Delete a version (cannot delete the latest version)
 */
export async function deleteVersion(documentId: string, versionId: string): Promise<boolean> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Delete version access error:', access.error)
    return false
  }
  const { admin } = access
  
  // Check if this is the latest version
  const { data: latest } = await admin
    .from('document_versions')
    .select('id')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)
  
  if (latest && latest.length > 0 && latest[0].id === versionId) {
    return false // Cannot delete the latest version
  }
  
  const { error } = await admin
    .from('document_versions')
    .delete()
    .eq('id', versionId)
    .eq('document_id', documentId)
  
  if (error) {
    console.error('[v0] Delete version error:', error)
    return false
  }
  
  revalidatePath(`/documents/${documentId}`)
  
  return true
}

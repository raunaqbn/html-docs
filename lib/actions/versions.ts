'use server'

import { createClient } from '@/lib/supabase/server'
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

/**
 * Get all versions for a document
 */
export async function getDocumentVersions(documentId: string): Promise<DocumentVersion[]> {
  const supabase = await createClient()
  
  const { data: versions, error } = await supabase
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
  
  // Get user names for creators
  const userIds = versions.map(v => v.created_by).filter(Boolean)
  let userMap: Record<string, string> = {}
  
  if (userIds.length > 0) {
    const { data: users } = await supabase
      .from('users')
      .select('id, display_name, email')
      .in('id', userIds)
    
    if (users) {
      userMap = users.reduce((acc, u) => {
        acc[u.id] = u.display_name || u.email?.split('@')[0] || 'Unknown'
        return acc
      }, {} as Record<string, string>)
    }
  }
  
  return versions.map(v => ({
    ...v,
    created_by_name: v.created_by ? (userMap[v.created_by] || 'Unknown User') : 'Anonymous',
  })) as DocumentVersion[]
}

/**
 * Create a new version snapshot of the document
 */
export async function createVersion(documentId: string): Promise<DocumentVersion | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  
  // Get the current document state
  const { data: document, error: docError } = await supabase
    .from('documents')
    .select('id, title, html_content')
    .eq('id', documentId)
    .single()
  
  if (docError || !document) {
    console.error('[v0] Get document for version error:', docError)
    return null
  }
  
  // Get all regions
  const { data: regions } = await supabase
    .from('editable_regions')
    .select('region_key, content')
    .eq('document_id', documentId)
  
  // Get the next version number
  const { data: versionData } = await supabase
    .from('document_versions')
    .select('version_number')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)
  
  const nextVersion = (versionData?.[0]?.version_number || 0) + 1
  
  // Create the snapshot
  const snapshot = {
    title: document.title,
    html_content: document.html_content,
    regions: (regions || []).map(r => ({
      region_key: r.region_key,
      content: r.content,
    })),
  }
  
  const { data: newVersion, error: insertError } = await supabase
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
  
  const displayName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Anonymous'
  
  return {
    ...newVersion,
    created_by_name: displayName,
  } as DocumentVersion
}

/**
 * Restore a document to a specific version
 */
export async function restoreVersion(documentId: string, versionId: string): Promise<boolean> {
  const supabase = await createClient()
  
  // Get the version snapshot
  const { data: version, error: versionError } = await supabase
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
  const { error: updateError } = await supabase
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
  await supabase
    .from('editable_regions')
    .delete()
    .eq('document_id', documentId)
  
  // Insert regions from snapshot
  if (snapshot.regions.length > 0) {
    const regionInserts = snapshot.regions.map(r => ({
      document_id: documentId,
      region_key: r.region_key,
      content: r.content,
    }))
    
    await supabase
      .from('editable_regions')
      .insert(regionInserts)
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
  const supabase = await createClient()
  
  // Check if this is the latest version
  const { data: latest } = await supabase
    .from('document_versions')
    .select('id')
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)
  
  if (latest && latest.length > 0 && latest[0].id === versionId) {
    return false // Cannot delete the latest version
  }
  
  const { error } = await supabase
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

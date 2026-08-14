'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { bustDocumentCache } from '@/lib/actions/documents'
import { revalidatePath } from 'next/cache'
import {
  refreshStructuredProjection,
  restoreStructuredContent,
} from '@/lib/structured-documents'
import { structuredContentToMarkdown } from '@html-docs/editor/structured/markdown'

// Version shape + snapshot helpers live in a plain module so the
// API-path version ops can share them without importing this
// 'use server' file. Re-exported so existing importers
// (`@/lib/actions/versions`) keep working unchanged.
import type { DocumentVersion, VersionSnapshot } from '@/lib/version-shape'
import {
  snapshotsEqual,
  fetchAllVersionRegions,
  insertVersionRegions,
  pruneAutoVersions,
} from '@/lib/version-shape'

export type { DocumentVersion } from '@/lib/version-shape'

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
    .select('*')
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
      name,
      snapshot,
      editor_engine,
      created_by,
      created_at,
      author_type,
      agent_name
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
    name: string | null
    snapshot: DocumentVersion['snapshot']
    editor_engine: 'regions' | 'structured' | null
    created_by: string | null
    created_at: string
    author_type: 'human' | 'agent' | null
    agent_name: string | null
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
    author_type: v.author_type === 'agent' ? 'agent' : 'human',
    agent_name: v.agent_name ?? null,
    created_by_name:
      v.author_type === 'agent'
        ? v.agent_name || 'Agent'
        : v.created_by
          ? userMap[v.created_by] || 'Unknown User'
          : 'Anonymous',
  })) as DocumentVersion[]
}

/**
 * Create a version snapshot of the document.
 *
 * `name` — given for a user-named version, omitted for an auto-capture.
 * An auto-capture that records no change since the latest version is
 * skipped (the latest version is returned). Naming an unchanged
 * document renames the latest version instead of no-op'ing.
 */
export async function createVersion(
  documentId: string,
  name?: string,
): Promise<DocumentVersion | null> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Create version access error:', access.error)
    return null
  }
  const { admin, user, document } = access

  let snapshot: VersionSnapshot
  if (document.editor_engine === 'structured') {
    try {
      const projection = await refreshStructuredProjection(documentId, {
        admin,
        requireCurrent: true,
      })
      if (!projection) return null
      snapshot = {
        editor_engine: 'structured',
        title: document.title,
        html_content: projection.compiled_html,
        regions: [],
        schema_version: projection.schema_version,
        content: projection.content,
        theme: projection.theme,
        source_format:
          document.source_format === 'markdown' ? 'markdown' : 'html',
        source_markdown:
          document.source_format === 'markdown'
            ? structuredContentToMarkdown(
                projection.content,
                document.source_markdown,
              )
            : null,
        markdown_dialect:
          document.source_format === 'markdown' ? 'gfm' : null,
      }
    } catch (error) {
      console.error('[structured] version projection refresh failed:', error)
      return null
    }
  } else {
    let regions: Array<{ region_key: string; content: string }> = []
    try {
      regions = await fetchAllVersionRegions(admin, documentId)
    } catch (error) {
      console.error('[v0] Get regions for version error:', error)
      return null
    }
    snapshot = {
      editor_engine: 'regions',
      title: document.title,
      html_content: document.html_content,
      regions: regions.map((r) => ({
        region_key: r.region_key,
        content: r.content,
      })),
    }
  }
  const trimmedName = name?.trim() || null

  // Look at the latest version: it gives the next version number and
  // lets us skip a duplicate auto-capture (or rename it in place).
  const { data: latestRows, error: latestError } = await admin
    .from('document_versions')
    .select(
      'id, version_number, name, snapshot, created_by, created_at, author_type, agent_name',
    )
    .eq('document_id', documentId)
    .order('version_number', { ascending: false })
    .limit(1)

  if (latestError) {
    console.error('[v0] Get latest version error:', latestError)
    return null
  }

  const latest = latestRows?.[0] as
    | {
        id: string
        version_number: number
        name: string | null
        snapshot: VersionSnapshot
        created_by: string | null
        created_at: string
        author_type: 'human' | 'agent' | null
        agent_name: string | null
      }
    | undefined

  if (latest && snapshotsEqual(latest.snapshot, snapshot)) {
    // Nothing changed since the latest version.
    if (trimmedName && trimmedName !== latest.name) {
      // A "Name current version" click must still take effect.
      const { data: renamed } = await admin
        .from('document_versions')
        .update({ name: trimmedName })
        .eq('id', latest.id)
        .select()
        .single()
      revalidatePath(`/documents/${documentId}`)
      if (renamed) {
        return {
          ...(renamed as Omit<DocumentVersion, 'created_by_name'>),
          created_by_name: displayNameForUser(user),
        }
      }
    }
    return {
      id: latest.id,
      document_id: documentId,
      version_number: latest.version_number,
      name: latest.name,
      snapshot: latest.snapshot,
      created_by: latest.created_by,
      created_by_name: displayNameForUser(user),
      created_at: latest.created_at,
      author_type: latest.author_type === 'agent' ? 'agent' : 'human',
      agent_name: latest.agent_name ?? null,
    }
  }

  const nextVersion = (latest?.version_number || 0) + 1

  const { data: newVersion, error: insertError } = await admin
    .from('document_versions')
    .insert({
      document_id: documentId,
      version_number: nextVersion,
      name: trimmedName,
      snapshot,
      editor_engine: document.editor_engine === 'structured' ? 'structured' : 'regions',
      created_by: user?.id || null,
    })
    .select()
    .single()

  if (insertError || !newVersion) {
    console.error('[v0] Create version error:', insertError)
    return null
  }

  revalidatePath(`/documents/${documentId}`)

  // Keep auto-version growth bounded — fire-and-forget, never throws.
  if (!trimmedName) {
    void pruneAutoVersions(documentId, admin).catch((e) =>
      console.error('[v0] Prune auto versions error:', e),
    )
  }

  return {
    ...(newVersion as Omit<DocumentVersion, 'created_by_name'>),
    created_by_name: displayNameForUser(user),
  }
}

/**
 * Set or clear a version's name. An empty name reverts the version to
 * an auto-captured (timestamp-labelled) one.
 */
export async function renameVersion(
  documentId: string,
  versionId: string,
  name: string,
): Promise<boolean> {
  const access = await getVersionAccess(documentId)
  if (!access.ok) {
    console.error('[v0] Rename version access error:', access.error)
    return false
  }
  const { admin } = access

  const { error } = await admin
    .from('document_versions')
    .update({ name: name.trim() || null })
    .eq('id', versionId)
    .eq('document_id', documentId)

  if (error) {
    console.error('[v0] Rename version error:', error)
    return false
  }

  revalidatePath(`/documents/${documentId}`)
  return true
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
    .select('snapshot, editor_engine')
    .eq('id', versionId)
    .eq('document_id', documentId)
    .single()
  
  if (versionError || !version) {
    console.error('[v0] Get version for restore error:', versionError)
    return false
  }
  
  const snapshot = version.snapshot as DocumentVersion['snapshot']

  if (
    version.editor_engine === 'structured' ||
    snapshot.editor_engine === 'structured'
  ) {
    if (snapshot.editor_engine !== 'structured') {
      console.error('[structured] version discriminator and snapshot disagree')
      return false
    }
    try {
      await restoreStructuredContent({
        documentId,
        content: snapshot.content,
        theme: snapshot.theme,
        title: snapshot.title,
        sourceFormat: snapshot.source_format,
        sourceMarkdown: snapshot.source_markdown,
        admin,
      })
      revalidatePath(`/documents/${documentId}`)
      await bustDocumentCache(documentId)
      return true
    } catch (error) {
      console.error('[structured] restore version failed:', error)
      return false
    }
  }
  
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

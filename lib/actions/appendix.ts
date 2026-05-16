'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { revalidatePath } from 'next/cache'
import type { AppendixFile, GenerateAppendixFile } from '@/lib/types'

const MAX_APPENDIX_FILES = 20
const MAX_APPENDIX_FILE_BYTES = 1_000_000

type AppendixAccess =
  | { ok: true; admin: ReturnType<typeof createAdminClient>; user: { id: string } | null; canEdit: boolean }
  | { ok: false; error: string }

async function getAppendixAccess(documentId: string, requireEdit: boolean): Promise<AppendixAccess> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()

  const admin = createAdminClient()
  const { data: document, error } = await admin
    .from('documents')
    .select('id, owner_id, visibility, share_can_edit')
    .eq('id', documentId)
    .single()

  if (error || !document) {
    return { ok: false, error: 'Document not found.' }
  }

  const isOwner = !!user && document.owner_id === user.id
  const isAdminUser = !!user && isAdmin(user)

  if (isOwner || isAdminUser) {
    return { ok: true, admin, user: user ? { id: user.id } : null, canEdit: true }
  }

  if (user) {
    const { data: collaborator } = await admin
      .from('document_collaborators')
      .select('role')
      .eq('document_id', documentId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (collaborator && (collaborator.role === 'editor' || collaborator.role === 'admin')) {
      return { ok: true, admin, user: { id: user.id }, canEdit: true }
    }
  }

  if (requireEdit) {
    if (document.visibility !== 'private' && document.share_can_edit) {
      return { ok: true, admin, user: user ? { id: user.id } : null, canEdit: true }
    }
    return { ok: false, error: 'You do not have edit access to this document.' }
  }

  if (document.visibility === 'private' && !isOwner && !isAdminUser) {
    return { ok: false, error: 'You do not have access to this document.' }
  }

  return { ok: true, admin, user: user ? { id: user.id } : null, canEdit: false }
}

export async function getAppendixFiles(documentId: string): Promise<AppendixFile[]> {
  const access = await getAppendixAccess(documentId, false)
  if (!access.ok) {
    return []
  }
  const { data, error } = await access.admin
    .from('document_appendix_files')
    .select('*')
    .eq('document_id', documentId)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('[appendix] list error:', error)
    return []
  }
  return (data ?? []) as AppendixFile[]
}

export type AddAppendixResult =
  | { ok: true; file: AppendixFile }
  | { ok: false; error: string }

export async function addAppendixFile(
  documentId: string,
  file: GenerateAppendixFile,
): Promise<AddAppendixResult> {
  const access = await getAppendixAccess(documentId, true)
  if (!access.ok) return { ok: false, error: access.error }

  const name = typeof file.name === 'string' && file.name.trim() ? file.name.trim().slice(0, 200) : 'attached-file'
  const content = typeof file.content === 'string' ? file.content : ''
  if (!content.trim()) return { ok: false, error: 'File is empty.' }

  const sizeBytes = Buffer.byteLength(content, 'utf8')
  if (sizeBytes > MAX_APPENDIX_FILE_BYTES) {
    return { ok: false, error: `File too large. Max ${Math.round(MAX_APPENDIX_FILE_BYTES / 1024)}KB.` }
  }

  const { count } = await access.admin
    .from('document_appendix_files')
    .select('id', { count: 'exact', head: true })
    .eq('document_id', documentId)
  if ((count ?? 0) >= MAX_APPENDIX_FILES) {
    return { ok: false, error: `Max ${MAX_APPENDIX_FILES} appendix files per document.` }
  }

  const { data, error } = await access.admin
    .from('document_appendix_files')
    .insert({
      document_id: documentId,
      name,
      mime_type: file.mimeType ?? null,
      content,
      size_bytes: sizeBytes,
      source: 'upload',
      created_by: access.user?.id ?? null,
    })
    .select()
    .single()

  if (error || !data) {
    console.error('[appendix] insert error:', error)
    return { ok: false, error: error?.message ?? 'Failed to add file.' }
  }

  revalidatePath(`/documents/${documentId}`)
  return { ok: true, file: data as AppendixFile }
}

export async function deleteAppendixFile(
  documentId: string,
  fileId: string,
): Promise<{ ok: boolean; error?: string }> {
  const access = await getAppendixAccess(documentId, true)
  if (!access.ok) return { ok: false, error: access.error }

  const { error } = await access.admin
    .from('document_appendix_files')
    .delete()
    .eq('id', fileId)
    .eq('document_id', documentId)

  if (error) {
    console.error('[appendix] delete error:', error)
    return { ok: false, error: error.message }
  }
  revalidatePath(`/documents/${documentId}`)
  return { ok: true }
}

export async function persistGenerationAppendix(
  admin: ReturnType<typeof createAdminClient>,
  documentId: string,
  files: GenerateAppendixFile[],
  userId: string | null,
): Promise<void> {
  if (!files || files.length === 0) return
  const rows = files
    .filter((f) => typeof f.content === 'string' && f.content.trim().length > 0)
    .map((f) => ({
      document_id: documentId,
      name: (typeof f.name === 'string' && f.name.trim() ? f.name.trim() : 'attached-file').slice(0, 200),
      mime_type: f.mimeType ?? null,
      content: f.content,
      size_bytes: Buffer.byteLength(f.content, 'utf8'),
      source: 'generation' as const,
      created_by: userId,
    }))
  if (rows.length === 0) return
  const { error } = await admin.from('document_appendix_files').insert(rows)
  if (error) {
    console.error('[appendix] persist generation error:', error)
  }
}

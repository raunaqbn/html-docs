'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  createStudioEditRequest,
  rollbackVideoProjectVersion,
  updateStudioSelection,
  upsertStudioDraft,
  upsertManualOverride,
} from '@/lib/course-video-ops'

async function studioAuth() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) throw new Error('Sign in to use Guided Studio.')
  return { user, admin: createAdminClient() }
}

export async function saveStudioSelectionAction(
  compositionId: string,
  context: Record<string, unknown>,
) {
  const { user, admin } = await studioAuth()
  const result = await updateStudioSelection(admin, user.id, compositionId, context)
  if (!result) throw new Error('Video not found.')
  return result
}

export async function createStudioEditRequestAction(
  compositionId: string,
  instruction: string,
  selection?: Record<string, unknown>,
) {
  const { user, admin } = await studioAuth()
  if (!instruction.trim()) throw new Error('Describe the change for the agent.')
  const result = await createStudioEditRequest(admin, user.id, compositionId, instruction, selection)
  if (!result) throw new Error('Video not found.')
  revalidatePath(`/videos/${compositionId}/studio`)
  return result
}

export async function saveStudioOverrideAction(
  compositionId: string,
  sceneId: string,
  elementId: string,
  properties: Record<string, unknown>,
) {
  const { user, admin } = await studioAuth()
  const result = await upsertManualOverride(admin, user.id, compositionId, { sceneId, elementId, properties })
  if (!result) throw new Error('Video not found.')
  revalidatePath(`/videos/${compositionId}/studio`)
  return result
}

export async function rollbackStudioVersionAction(compositionId: string, versionId: string) {
  const { user, admin } = await studioAuth()
  const result = await rollbackVideoProjectVersion(admin, user.id, compositionId, versionId)
  if (!result) throw new Error('Video version not found.')
  revalidatePath(`/videos/${compositionId}/studio`)
  return result
}

export async function saveStudioDraftAction(
  compositionId: string,
  patch: Record<string, unknown>,
) {
  const { user, admin } = await studioAuth()
  const result = await upsertStudioDraft(admin, user.id, compositionId, patch)
  if (!result) throw new Error('Video not found.')
  revalidatePath(`/videos/${compositionId}/studio`)
  return result
}

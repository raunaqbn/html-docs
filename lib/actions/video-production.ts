'use server'

import { randomUUID } from 'node:crypto'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function createVideoProductionProjectAction(input: {
  documentId: string
  prompt: string
  title?: string
  aspectRatio: 'landscape' | 'portrait' | 'square'
  targetMinutes: number
  afterRegionKey?: string | null
  voiceProfile: 'warm-teacher' | 'precise-engineer' | 'gentle-guide' | 'energetic-coach'
}) {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) throw new Error('Sign in to create a video project.')
  const admin = createAdminClient()
  const { data: document } = await admin
    .from('documents')
    .select('id, owner_id, title')
    .eq('id', input.documentId)
    .maybeSingle()
  if (!document || document.owner_id !== user.id) throw new Error('Only the document owner can create this video project.')
  if (!input.prompt.trim()) throw new Error('Describe what the lesson should teach.')
  const dimensions = input.aspectRatio === 'portrait'
    ? { width: 720, height: 1280 }
    : input.aspectRatio === 'square'
      ? { width: 1080, height: 1080 }
      : { width: 1280, height: 720 }
  const compositionId = randomUUID()
  const shareCode = randomUUID().replaceAll('-', '').slice(0, 10)
  const targetMinutes = Math.max(1, Math.min(30, input.targetMinutes || 7))
  const title = input.title?.trim() || `${document.title || 'Document'} explainer`
  const { error } = await admin.from('video_compositions').insert({
    id: compositionId,
    share_code: shareCode,
    document_id: document.id,
    owner_id: user.id,
    title: title.slice(0, 200),
    prompt: input.prompt.trim().slice(0, 4_000),
    status: 'generating',
    version: 1,
    width: dimensions.width,
    height: dimensions.height,
    fps: 30,
    duration_ms: targetMinutes * 60_000,
    composition: null,
    provider: 'local-agent',
    generation_metadata: {
      execution: 'local-agent',
      production_project: true,
      anchor_region_key: input.afterRegionKey ?? null,
      voice_profile: input.voiceProfile,
      target_minutes: targetMinutes,
      private_preview: true,
    },
  })
  if (error) throw new Error(`Could not create video project: ${error.message}`)
  const { error: requestError } = await admin.from('video_edit_requests').insert({
    composition_id: compositionId,
    requested_by: user.id,
    instruction: input.prompt.trim().slice(0, 4_000),
    selection_context: {
      documentId: document.id,
      title,
      voiceProfile: input.voiceProfile,
      targetMinutes,
      aspectRatio: input.aspectRatio,
    },
  })
  if (requestError) {
    await admin.from('video_compositions').delete().eq('id', compositionId)
    throw new Error(`Could not queue the production brief: ${requestError.message}`)
  }
  return {
    compositionId,
    studioUrl: `/videos/${compositionId}/studio`,
    agentCommand: `html-docs-video studio requests ${compositionId}`,
    privatePreview: true,
  }
}

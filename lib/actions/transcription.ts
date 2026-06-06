'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { TranscriptionSession, TranscriptionSegment } from '@/lib/types'

/**
 * Create a new transcription session for a document. The session tracks
 * recording lifecycle (recording → paused → stopped → cleaned) and
 * links individual Whisper-returned segments to the document.
 */
export async function createTranscriptionSession(
  documentId: string,
): Promise<{ id: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('transcription_sessions')
    .insert({
      document_id: documentId,
      status: 'recording',
      user_id: user?.id ?? null,
    })
    .select('id')
    .single()

  if (error || !data) {
    console.error('[transcription] create session error:', error)
    throw new Error('Could not start transcription session.')
  }

  return { id: data.id }
}

/**
 * Update a session's status. Called when the user pauses, stops, or
 * triggers AI cleanup.
 */
export async function updateSessionStatus(
  sessionId: string,
  status: 'paused' | 'recording' | 'stopped' | 'cleaned',
): Promise<void> {
  const admin = createAdminClient()
  const update: Record<string, unknown> = { status }
  if (status === 'stopped' || status === 'cleaned') {
    update.stopped_at = new Date().toISOString()
  }
  const { error } = await admin
    .from('transcription_sessions')
    .update(update)
    .eq('id', sessionId)
  if (error) {
    console.error('[transcription] update status error:', error)
  }
}

/**
 * Get the most recent active (recording or paused) session for a
 * document, if any. Used on panel mount to detect and recover from a
 * page reload mid-recording.
 */
export async function getActiveSession(
  documentId: string,
): Promise<TranscriptionSession | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('transcription_sessions')
    .select('*')
    .eq('document_id', documentId)
    .in('status', ['recording', 'paused'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) {
    console.error('[transcription] get active session error:', error)
    return null
  }
  return data as TranscriptionSession | null
}

/**
 * Fetch all segments for a session, ordered by segment index.
 */
export async function getSessionSegments(
  sessionId: string,
): Promise<TranscriptionSegment[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('transcription_segments')
    .select('*')
    .eq('session_id', sessionId)
    .order('segment_index', { ascending: true })
  if (error) {
    console.error('[transcription] get segments error:', error)
    return []
  }
  return (data ?? []) as TranscriptionSegment[]
}

/**
 * Delete a session and all its segments. Used for "Discard" on
 * recovery or general cleanup.
 */
export async function deleteSession(sessionId: string): Promise<void> {
  const admin = createAdminClient()
  // Segments cascade via FK, but belt-and-suspenders:
  await admin
    .from('transcription_segments')
    .delete()
    .eq('session_id', sessionId)
  await admin
    .from('transcription_sessions')
    .delete()
    .eq('id', sessionId)
}

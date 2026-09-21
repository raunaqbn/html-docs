import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const maxDuration = 30

/**
 * POST /api/transcribe
 *
 * Receives an audio blob (multipart/form-data), forwards it to the
 * OpenAI Whisper API for speech-to-text, persists the segment, and
 * returns the transcribed text.
 *
 * GATEWAY EXEMPTION: chat completions route through OpenRouter
 * (`lib/ai/openrouter.ts`), but OpenRouter serves no audio-transcription
 * endpoint, so this calls OpenAI directly and needs OPENAI_API_KEY.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      { error: 'OPENAI_API_KEY is not configured.' },
      { status: 500 },
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json(
      { error: 'Request must be multipart/form-data.' },
      { status: 400 },
    )
  }

  const audio = formData.get('audio')
  const documentId = formData.get('documentId') as string | null
  const sessionId = formData.get('sessionId') as string | null
  const segmentIndexRaw = formData.get('segmentIndex') as string | null

  if (!audio || !(audio instanceof File || audio instanceof Blob)) {
    return NextResponse.json(
      { error: '`audio` file is required.' },
      { status: 400 },
    )
  }
  if (!documentId || !sessionId) {
    return NextResponse.json(
      { error: '`documentId` and `sessionId` are required.' },
      { status: 400 },
    )
  }

  const segmentIndex = parseInt(segmentIndexRaw ?? '0', 10)

  // Forward to OpenAI Whisper API
  const whisperForm = new FormData()
  whisperForm.append('file', audio, 'audio.webm')
  whisperForm.append('model', 'whisper-1')
  whisperForm.append('response_format', 'json')
  // Hint language for better accuracy. English default; could be made
  // configurable per-session later.
  whisperForm.append('language', 'en')

  let text = ''
  try {
    const response = await fetch(
      'https://api.openai.com/v1/audio/transcriptions',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: whisperForm,
        signal: AbortSignal.timeout(25_000),
      },
    )

    if (!response.ok) {
      const detail = await response.text().catch(() => '')
      console.error(
        '[transcribe] Whisper API error:',
        response.status,
        detail.slice(0, 500),
      )
      return NextResponse.json(
        { error: `Whisper API error (${response.status}).` },
        { status: 502 },
      )
    }

    const payload = (await response.json()) as { text?: string }
    text = (payload.text ?? '').trim()
  } catch (err) {
    console.error('[transcribe] Whisper call failed:', err)
    return NextResponse.json(
      { error: 'Transcription request failed.' },
      { status: 502 },
    )
  }

  // Persist segment (even if empty — useful for debugging silence gaps)
  if (text) {
    const admin = createAdminClient()
    const { error: insertError } = await admin
      .from('transcription_segments')
      .insert({
        session_id: sessionId,
        document_id: documentId,
        segment_index: segmentIndex,
        raw_text: text,
      })
    if (insertError) {
      console.error('[transcribe] segment insert error:', insertError)
      // Non-fatal — the text was still transcribed. Log and continue.
    }
  }

  return NextResponse.json({ text, segmentIndex })
}

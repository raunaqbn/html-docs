'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** How often (ms) to flush buffered audio chunks to the consumer.
 *  15 s gives Whisper enough context to produce accurate, complete
 *  sentences without eating words at chunk boundaries. */
const FLUSH_INTERVAL_MS = 15_000

/** Preferred MIME types in order. Whisper accepts all of these. */
const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
]

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm'
  for (const mime of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return 'audio/webm' // last resort
}

export interface AudioRecorderState {
  isRecording: boolean
  isPaused: boolean
  /** Elapsed recording time in seconds (pauses are excluded). */
  duration: number
  /** Human-readable error message, or null. */
  error: string | null
}

export interface AudioRecorderActions {
  start: () => Promise<void>
  stop: () => void
  pause: () => void
  resume: () => void
}

interface UseAudioRecorderOpts {
  /** Called every ~7 s with a complete audio blob ready for upload. */
  onChunkReady: (blob: Blob, chunkIndex: number) => void
}

/**
 * React hook wrapping the browser MediaRecorder API.
 *
 * Captures microphone audio, buffers chunks internally, and flushes a
 * single blob to `onChunkReady` every ~7 seconds. Handles MIME type
 * negotiation (webm → mp4 fallback for Safari), mic permissions, and
 * cleanup on unmount.
 */
export function useAudioRecorder({
  onChunkReady,
}: UseAudioRecorderOpts): AudioRecorderState & AudioRecorderActions {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const bufferRef = useRef<Blob[]>([])
  const chunkIndexRef = useRef(0)
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mimeRef = useRef(pickMimeType())
  const onChunkReadyRef = useRef(onChunkReady)
  onChunkReadyRef.current = onChunkReady

  // Flush buffered audio chunks into a single blob and hand to consumer.
  const flush = useCallback(() => {
    const chunks = bufferRef.current
    if (chunks.length === 0) return
    const blob = new Blob(chunks, { type: mimeRef.current })
    bufferRef.current = []
    // Skip tiny blobs — they're usually just silence/noise and Whisper
    // returns empty text for them. 5KB is ~0.3s of opus audio.
    if (blob.size < 5000) return
    const idx = chunkIndexRef.current++
    onChunkReadyRef.current(blob, idx)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream

      const mime = pickMimeType()
      mimeRef.current = mime
      const recorder = new MediaRecorder(stream, { mimeType: mime })
      recorderRef.current = recorder

      bufferRef.current = []
      chunkIndexRef.current = 0

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) bufferRef.current.push(e.data)
      }

      recorder.onerror = (e) => {
        console.error('[audio-recorder] MediaRecorder error:', e)
        setError('Recording error. Please try again.')
      }

      // Collect data every second so we have fine-grained chunks to
      // assemble into ~15 s blobs.
      recorder.start(1000)
      setIsRecording(true)
      setIsPaused(false)
      setDuration(0)

      // Flush every FLUSH_INTERVAL_MS
      flushTimerRef.current = setInterval(flush, FLUSH_INTERVAL_MS)

      // Duration ticker — every second
      tickTimerRef.current = setInterval(() => {
        setDuration((d) => d + 1)
      }, 1000)
    } catch (err) {
      const e = err as DOMException | Error
      if (e.name === 'NotAllowedError') {
        setError('Microphone access was denied. Check your browser settings.')
      } else if (e.name === 'NotFoundError') {
        setError('No microphone found. Connect a microphone and try again.')
      } else {
        setError(e.message || 'Could not start recording.')
      }
    }
  }, [flush])

  const stop = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    }
    // Flush any remaining buffered audio
    flush()

    // Stop all tracks to release the microphone
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    recorderRef.current = null

    if (flushTimerRef.current) clearInterval(flushTimerRef.current)
    if (tickTimerRef.current) clearInterval(tickTimerRef.current)
    flushTimerRef.current = null
    tickTimerRef.current = null

    setIsRecording(false)
    setIsPaused(false)
  }, [flush])

  const pause = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state === 'recording') {
      recorder.pause()
      setIsPaused(true)
      // Pause the duration ticker
      if (tickTimerRef.current) {
        clearInterval(tickTimerRef.current)
        tickTimerRef.current = null
      }
    }
  }, [])

  const resume = useCallback(() => {
    const recorder = recorderRef.current
    if (recorder && recorder.state === 'paused') {
      recorder.resume()
      setIsPaused(false)
      // Resume the duration ticker
      tickTimerRef.current = setInterval(() => {
        setDuration((d) => d + 1)
      }, 1000)
    }
  }, [])

  // Cleanup on unmount — release mic, clear timers
  useEffect(() => {
    return () => {
      recorderRef.current?.stop()
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (flushTimerRef.current) clearInterval(flushTimerRef.current)
      if (tickTimerRef.current) clearInterval(tickTimerRef.current)
    }
  }, [])

  return { isRecording, isPaused, duration, error, start, stop, pause, resume }
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** How often (ms) to restart the recorder and flush a chunk.
 *  6 s keeps the transcript feeling real-time while giving Whisper
 *  enough context for reasonable sentence boundaries. */
const CHUNK_DURATION_MS = 6_000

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
  return 'audio/webm'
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
  /** Called with a complete audio blob ready for upload. */
  onChunkReady: (blob: Blob, chunkIndex: number) => void
}

/**
 * React hook wrapping the browser MediaRecorder API.
 *
 * Strategy: instead of buffering ondataavailable chunks and flushing
 * on an interval (which proved fragile — the interval dies silently
 * in some browsers after the first cycle), we **stop and restart**
 * the MediaRecorder every CHUNK_DURATION_MS. Each stop produces a
 * complete, self-contained audio file via the onstop handler. The
 * stream stays alive across restarts so the mic indicator persists.
 *
 * This is the same approach Otter.ai and similar tools use.
 */
export function useAudioRecorder({
  onChunkReady,
}: UseAudioRecorderOpts): AudioRecorderState & AudioRecorderActions {
  const [isRecording, setIsRecording] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const streamRef = useRef<MediaStream | null>(null)
  const chunkIndexRef = useRef(0)
  const cycleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tickTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mimeRef = useRef(pickMimeType())
  const onChunkReadyRef = useRef(onChunkReady)
  const isRecordingRef = useRef(false)
  const isPausedRef = useRef(false)
  const activeRecorderRef = useRef<MediaRecorder | null>(null)
  onChunkReadyRef.current = onChunkReady

  /**
   * Start a single recording cycle: create a fresh MediaRecorder on
   * the existing stream, record for CHUNK_DURATION_MS, then fire
   * onChunkReady with the resulting blob and schedule the next cycle.
   */
  const runCycle = useCallback(() => {
    const stream = streamRef.current
    if (!stream || !isRecordingRef.current) return

    const mime = mimeRef.current
    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime })
    } catch (e) {
      console.error('[audio-recorder] failed to create MediaRecorder:', e)
      return
    }
    activeRecorderRef.current = recorder

    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data)
    }

    recorder.onstop = () => {
      activeRecorderRef.current = null
      if (chunks.length === 0) return
      const blob = new Blob(chunks, { type: mime })
      // Skip tiny blobs (< 5KB) — just silence/noise
      if (blob.size < 5000) return
      const idx = chunkIndexRef.current++
      onChunkReadyRef.current(blob, idx)
    }

    recorder.onerror = (e) => {
      console.error('[audio-recorder] MediaRecorder error:', e)
    }

    recorder.start()

    // Schedule stop after CHUNK_DURATION_MS → onstop fires → next cycle
    cycleTimerRef.current = setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop()
      }
      // Schedule next cycle (if still recording and not paused)
      if (isRecordingRef.current && !isPausedRef.current) {
        runCycle()
      }
    }, CHUNK_DURATION_MS)
  }, [])

  const start = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      mimeRef.current = pickMimeType()
      chunkIndexRef.current = 0
      isRecordingRef.current = true
      isPausedRef.current = false

      setIsRecording(true)
      setIsPaused(false)
      setDuration(0)

      // Duration ticker
      tickTimerRef.current = setInterval(() => {
        setDuration((d) => d + 1)
      }, 1000)

      // Start the first recording cycle
      runCycle()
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
  }, [runCycle])

  const stop = useCallback(() => {
    isRecordingRef.current = false
    isPausedRef.current = false

    // Stop the current cycle timer
    if (cycleTimerRef.current) {
      clearTimeout(cycleTimerRef.current)
      cycleTimerRef.current = null
    }

    // Stop the active recorder — this triggers onstop which flushes
    // the final chunk
    const rec = activeRecorderRef.current
    if (rec && rec.state !== 'inactive') {
      rec.stop()
    }

    // Stop the tick timer
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }

    // Release the microphone
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null

    setIsRecording(false)
    setIsPaused(false)
  }, [])

  const pause = useCallback(() => {
    isPausedRef.current = true

    // Stop the cycle timer — no new cycles while paused
    if (cycleTimerRef.current) {
      clearTimeout(cycleTimerRef.current)
      cycleTimerRef.current = null
    }

    // Stop the active recorder to flush current audio
    const rec = activeRecorderRef.current
    if (rec && rec.state === 'recording') {
      rec.stop()
    }

    // Pause the duration ticker
    if (tickTimerRef.current) {
      clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }

    setIsPaused(true)
  }, [])

  const resume = useCallback(() => {
    isPausedRef.current = false
    setIsPaused(false)

    // Restart the duration ticker
    tickTimerRef.current = setInterval(() => {
      setDuration((d) => d + 1)
    }, 1000)

    // Start a new recording cycle
    runCycle()
  }, [runCycle])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      isRecordingRef.current = false
      if (cycleTimerRef.current) clearTimeout(cycleTimerRef.current)
      if (tickTimerRef.current) clearInterval(tickTimerRef.current)
      const rec = activeRecorderRef.current
      if (rec && rec.state !== 'inactive') rec.stop()
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return { isRecording, isPaused, duration, error, start, stop, pause, resume }
}

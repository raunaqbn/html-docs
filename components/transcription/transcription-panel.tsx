'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Wand2,
  X,
  Trash2,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { AudioRecorderState, AudioRecorderActions } from '@/hooks/use-audio-recorder'
import {
  createTranscriptionSession,
  updateSessionStatus,
  getActiveSession,
  getSessionSegments,
  deleteSession,
} from '@/lib/actions/transcription'

interface TranscriptionSegmentLocal {
  index: number
  text: string
  regionKey: string | null
  timestamp: string
}

interface TranscriptionPanelProps {
  documentId: string
  onClose: () => void
  /** Insert new regions into the document (optimistic path). */
  onInsertRegion: (regionKey: string, content: string) => void
  /** Replace a set of old regions with new structured ones. */
  onReplaceRegions: (
    removeKeys: string[],
    newBlocks: Array<{ tag: string; html: string }>,
  ) => void
  /** Recorder state — lives in document-viewer so switching panels
   *  doesn't interrupt recording. */
  recorder: AudioRecorderState & AudioRecorderActions
  /** The session ID managed by document-viewer. */
  sessionId: string | null
  onSessionChange: (sessionId: string | null) => void
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function TranscriptionPanel({
  documentId,
  onClose,
  onInsertRegion,
  onReplaceRegions,
  recorder,
  sessionId,
  onSessionChange,
}: TranscriptionPanelProps) {
  const [segments, setSegments] = useState<TranscriptionSegmentLocal[]>([])
  const [isCleaningUp, setIsCleaningUp] = useState(false)
  const [cleanupError, setCleanupError] = useState<string | null>(null)
  const [recovered, setRecovered] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new segments arrive
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [segments])

  // On mount, check for an existing active session (page reload recovery)
  useEffect(() => {
    if (sessionId) return // already have a session
    let cancelled = false
    ;(async () => {
      const active = await getActiveSession(documentId)
      if (cancelled || !active) return
      // Load segments from the recovered session
      const segs = await getSessionSegments(active.id)
      if (cancelled) return
      onSessionChange(active.id)
      setSegments(
        segs.map((s) => ({
          index: s.segment_index,
          text: s.raw_text,
          regionKey: s.region_key,
          timestamp: new Date(s.created_at).toLocaleTimeString(),
        })),
      )
      setRecovered(true)
      // Mark as stopped since we can't resume MediaRecorder after reload
      await updateSessionStatus(active.id, 'stopped')
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleStart = useCallback(async () => {
    setCleanupError(null)
    setRecovered(false)
    const session = await createTranscriptionSession(documentId)
    onSessionChange(session.id)
    setSegments([])
    await recorder.start()
  }, [documentId, onSessionChange, recorder])

  const handleStop = useCallback(async () => {
    recorder.stop()
    if (sessionId) {
      await updateSessionStatus(sessionId, 'stopped')
    }
  }, [recorder, sessionId])

  const handlePause = useCallback(async () => {
    recorder.pause()
    if (sessionId) {
      await updateSessionStatus(sessionId, 'paused')
    }
  }, [recorder, sessionId])

  const handleResume = useCallback(async () => {
    recorder.resume()
    if (sessionId) {
      await updateSessionStatus(sessionId, 'recording')
    }
  }, [recorder, sessionId])

  const handleDiscard = useCallback(async () => {
    if (recorder.isRecording) recorder.stop()
    if (sessionId) {
      await deleteSession(sessionId)
    }
    onSessionChange(null)
    setSegments([])
    setRecovered(false)
  }, [recorder, sessionId, onSessionChange])

  /** Called by the parent (document-viewer) when a Whisper chunk returns. */
  const addSegment = useCallback(
    (text: string, regionKey: string | null) => {
      setSegments((prev) => [
        ...prev,
        {
          index: prev.length,
          text,
          regionKey,
          timestamp: new Date().toLocaleTimeString(),
        },
      ])
    },
    [],
  )

  // Expose addSegment to parent via ref
  // (This is called from document-viewer's chunk handler)
  const addSegmentRef = useRef(addSegment)
  addSegmentRef.current = addSegment

  const handleCleanup = useCallback(async () => {
    if (segments.length === 0) return
    setIsCleaningUp(true)
    setCleanupError(null)

    const rawTranscript = segments.map((s) => s.text).join('\n')
    const regionKeys = segments
      .map((s) => s.regionKey)
      .filter((k): k is string => k !== null)

    try {
      const response = await fetch('/api/transcribe/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId,
          sessionId,
          rawTranscript,
        }),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string
        }
        throw new Error(data.error || `Cleanup failed (${response.status}).`)
      }

      const { blocks } = (await response.json()) as {
        blocks: Array<{ tag: string; html: string }>
      }

      if (!blocks || blocks.length === 0) {
        throw new Error('AI returned no structured content.')
      }

      // Replace raw transcript regions with structured meeting notes
      onReplaceRegions(regionKeys, blocks)

      if (sessionId) {
        await updateSessionStatus(sessionId, 'cleaned')
      }
    } catch (err) {
      console.error('[transcription] cleanup failed:', err)
      setCleanupError(
        err instanceof Error ? err.message : 'Cleanup failed. Try again.',
      )
    } finally {
      setIsCleaningUp(false)
    }
  }, [segments, documentId, sessionId, onReplaceRegions])

  const isStopped = !recorder.isRecording && sessionId !== null && segments.length > 0
  const hasTranscript = segments.length > 0

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--border)' }}
      >
        <h3 className="text-sm font-semibold">Meeting Transcription</h3>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Status bar */}
      {recorder.isRecording && (
        <div
          className="flex items-center gap-2 border-b px-4 py-2 text-sm"
          style={{ borderColor: 'var(--border)' }}
        >
          <span className="relative flex size-2.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex size-2.5 rounded-full bg-red-500" />
          </span>
          <span className="font-mono text-xs text-muted-foreground">
            {formatDuration(recorder.duration)}
          </span>
          {recorder.isPaused && (
            <span className="text-xs text-amber-600">Paused</span>
          )}
        </div>
      )}

      {/* Error display */}
      {recorder.error && (
        <div className="flex items-start gap-2 border-b px-4 py-3 text-sm text-destructive" style={{ borderColor: 'var(--border)' }}>
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p>{recorder.error}</p>
            <button
              onClick={handleStart}
              className="mt-1 text-xs underline hover:no-underline"
            >
              Try again
            </button>
          </div>
        </div>
      )}

      {/* Recovery banner */}
      {recovered && !recorder.isRecording && (
        <div className="flex items-center justify-between border-b px-4 py-2 text-xs text-muted-foreground" style={{ borderColor: 'var(--border)' }}>
          <span>Recovered {segments.length} segments from a previous session.</span>
          <button
            onClick={handleDiscard}
            className="text-destructive hover:underline"
          >
            Discard
          </button>
        </div>
      )}

      {/* Controls */}
      <div
        className="flex items-center justify-center gap-3 border-b px-4 py-3"
        style={{ borderColor: 'var(--border)' }}
      >
        {!recorder.isRecording ? (
          <button
            onClick={handleStart}
            className="inline-flex items-center gap-2 rounded-full bg-red-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600"
          >
            <Mic className="size-4" />
            {hasTranscript ? 'Record Again' : 'Start Recording'}
          </button>
        ) : (
          <>
            {recorder.isPaused ? (
              <button
                onClick={handleResume}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-muted/60"
                style={{ borderColor: 'var(--border)' }}
              >
                <Play className="size-3.5" />
                Resume
              </button>
            ) : (
              <button
                onClick={handlePause}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-muted/60"
                style={{ borderColor: 'var(--border)' }}
              >
                <Pause className="size-3.5" />
                Pause
              </button>
            )}
            <button
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
            >
              <Square className="size-3.5" />
              Stop
            </button>
          </>
        )}
        {hasTranscript && !recorder.isRecording && (
          <button
            onClick={handleDiscard}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            title="Discard transcript"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      {/* Transcript area */}
      <ScrollArea className="flex-1">
        <div ref={scrollRef} className="space-y-1 p-4">
          {segments.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-sm text-muted-foreground">
              <MicOff className="mb-3 size-8 opacity-40" />
              <p className="font-medium">No transcript yet</p>
              <p className="mt-1 text-xs">
                Click Start Recording to begin transcribing your meeting.
              </p>
            </div>
          ) : (
            segments.map((seg) => (
              <div
                key={seg.index}
                className="rounded-md border px-3 py-2 text-sm"
                style={{ borderColor: 'var(--border)' }}
              >
                <span className="mr-2 font-mono text-[10px] text-muted-foreground">
                  {seg.timestamp}
                </span>
                {seg.text}
              </div>
            ))
          )}
          {recorder.isRecording && !recorder.isPaused && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" />
              Listening…
            </div>
          )}
        </div>
      </ScrollArea>

      {/* AI Cleanup section */}
      {isStopped && !recorder.isRecording && (
        <div
          className="border-t p-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <button
            onClick={handleCleanup}
            disabled={isCleaningUp}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent/10 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isCleaningUp ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Wand2 className="size-4" />
            )}
            {isCleaningUp
              ? 'Structuring meeting notes…'
              : 'Structure as Meeting Notes'}
          </button>
          {cleanupError && (
            <p className="mt-2 text-xs text-destructive">{cleanupError}</p>
          )}
        </div>
      )}
    </div>
  )
}

// Re-export addSegment ref type for the parent
export type TranscriptionPanelHandle = {
  addSegment: (text: string, regionKey: string | null) => void
}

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
  FileText,
  Check,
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

export interface TranscriptionSegmentLocal {
  index: number
  text: string
  timestamp: string
  inserted: boolean
}

interface TranscriptionPanelProps {
  documentId: string
  onClose: () => void
  /**
   * Insert blocks into the document. Uses the same server action as
   * Docsmith (insertChatBlocks) — the parent handles the refetch.
   */
  onInsertBlocks: (blocks: Array<{ tag: string; html: string }>) => Promise<void>
  /** Recorder state — lives in document-viewer so switching panels
   *  doesn't interrupt recording. */
  recorder: AudioRecorderState & AudioRecorderActions
  /** Segments accumulated by the parent's chunk handler. */
  segments: TranscriptionSegmentLocal[]
  /** The session ID managed by document-viewer. */
  sessionId: string | null
  onSessionChange: (sessionId: string | null) => void
  /** Called when the user starts a fresh recording (clears segments). */
  onStartRecording: () => void
  /** Called when the user stops recording. */
  onStopRecording: () => void
  /** Mark a segment as inserted. */
  onSegmentInserted: (index: number) => void
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
}

export function TranscriptionPanel({
  documentId,
  onClose,
  onInsertBlocks,
  recorder,
  segments,
  sessionId,
  onSessionChange,
  onStartRecording,
  onStopRecording,
  onSegmentInserted,
}: TranscriptionPanelProps) {
  const [isInserting, setIsInserting] = useState(false)
  const [isCleaningUp, setIsCleaningUp] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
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
    if (sessionId) return
    let cancelled = false
    ;(async () => {
      const active = await getActiveSession(documentId)
      if (cancelled || !active) return
      onSessionChange(active.id)
      setRecovered(true)
      await updateSessionStatus(active.id, 'stopped')
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleStart = useCallback(async () => {
    setActionError(null)
    setRecovered(false)
    const session = await createTranscriptionSession(documentId)
    onSessionChange(session.id)
    onStartRecording()
    await recorder.start()
  }, [documentId, onSessionChange, onStartRecording, recorder])

  const handleStop = useCallback(async () => {
    recorder.stop()
    onStopRecording()
    if (sessionId) {
      await updateSessionStatus(sessionId, 'stopped')
    }
  }, [recorder, onStopRecording, sessionId])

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
    onStartRecording() // clears segments
    setRecovered(false)
  }, [recorder, sessionId, onSessionChange, onStartRecording])

  /** Insert the full transcript as raw paragraphs into the document. */
  const handleInsertRaw = useCallback(async () => {
    const uninserted = segments.filter((s) => !s.inserted)
    if (uninserted.length === 0) return
    setIsInserting(true)
    setActionError(null)
    try {
      const blocks = uninserted.map((s) => ({ tag: 'p', html: s.text }))
      await onInsertBlocks(blocks)
      for (const s of uninserted) {
        onSegmentInserted(s.index)
      }
    } catch (err) {
      console.error('[transcription] insert raw failed:', err)
      setActionError('Insert failed. Try again.')
    } finally {
      setIsInserting(false)
    }
  }, [segments, onInsertBlocks, onSegmentInserted])

  /** AI cleanup: structure the transcript, then insert as blocks. */
  const handleCleanup = useCallback(async () => {
    if (segments.length === 0) return
    setIsCleaningUp(true)
    setActionError(null)

    const rawTranscript = segments.map((s) => s.text).join('\n')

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

      await onInsertBlocks(blocks)

      // Mark all segments as inserted
      for (const s of segments) {
        onSegmentInserted(s.index)
      }

      if (sessionId) {
        await updateSessionStatus(sessionId, 'cleaned')
      }
    } catch (err) {
      console.error('[transcription] cleanup failed:', err)
      setActionError(
        err instanceof Error ? err.message : 'Cleanup failed. Try again.',
      )
    } finally {
      setIsCleaningUp(false)
    }
  }, [segments, documentId, sessionId, onInsertBlocks, onSegmentInserted])

  const hasTranscript = segments.length > 0
  const uninsertedCount = segments.filter((s) => !s.inserted).length
  const allInserted = hasTranscript && uninsertedCount === 0
  const busy = isInserting || isCleaningUp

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
        <div
          className="flex items-start gap-2 border-b px-4 py-3 text-sm text-destructive"
          style={{ borderColor: 'var(--border)' }}
        >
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
        <div
          className="flex items-center justify-between border-b px-4 py-2 text-xs text-muted-foreground"
          style={{ borderColor: 'var(--border)' }}
        >
          <span>Recovered transcript from a previous session.</span>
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
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-full bg-red-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-600 disabled:opacity-50"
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
            disabled={busy}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
            title="Discard transcript"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>

      {/* Transcript area */}
      <ScrollArea className="flex-1">
        <div ref={scrollRef} className="space-y-2 p-4">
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
                className={`rounded-lg border px-3 py-2.5 text-sm ${
                  seg.inserted
                    ? 'border-emerald-200 bg-emerald-50/40 text-muted-foreground'
                    : ''
                }`}
                style={
                  seg.inserted ? undefined : { borderColor: 'var(--border)' }
                }
              >
                <div className="mb-1 flex items-center gap-2">
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {seg.timestamp}
                  </span>
                  {seg.inserted && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600">
                      <Check className="size-2.5" />
                      in doc
                    </span>
                  )}
                </div>
                <p className="leading-relaxed">{seg.text}</p>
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

      {/* Footer actions — shown when there's un-inserted transcript */}
      {hasTranscript && !recorder.isRecording && !allInserted && (
        <div
          className="space-y-2 border-t p-4"
          style={{ borderColor: 'var(--border)' }}
        >
          {/* Insert raw transcript */}
          <button
            onClick={handleInsertRaw}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
            style={{ borderColor: 'var(--border)' }}
          >
            {isInserting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <FileText className="size-4" />
            )}
            {isInserting ? 'Inserting…' : `Insert Transcript (${uninsertedCount})`}
          </button>

          {/* AI cleanup + insert */}
          <button
            onClick={handleCleanup}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent/10 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-accent/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isCleaningUp ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Wand2 className="size-4" />
            )}
            {isCleaningUp
              ? 'Structuring meeting notes…'
              : 'Refine & Insert as Meeting Notes'}
          </button>
          {actionError && (
            <p className="mt-1 text-xs text-destructive">{actionError}</p>
          )}
        </div>
      )}

      {/* All inserted confirmation */}
      {allInserted && !recorder.isRecording && (
        <div
          className="flex items-center justify-center gap-2 border-t px-4 py-3 text-sm text-emerald-600"
          style={{ borderColor: 'var(--border)' }}
        >
          <Check className="size-4" />
          Transcript inserted into document
        </div>
      )}
    </div>
  )
}

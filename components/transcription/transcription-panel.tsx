'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  X,
  Trash2,
  AlertCircle,
  Loader2,
  FileText,
  Check,
  Send,
  Plus,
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
  onInsertBlocks: (blocks: Array<{ tag: string; html: string }>) => Promise<void>
  recorder: AudioRecorderState & AudioRecorderActions
  segments: TranscriptionSegmentLocal[]
  sessionId: string | null
  onSessionChange: (sessionId: string | null) => void
  onStartRecording: () => void
  onStopRecording: () => void
  onSegmentInserted: (index: number) => void
}

type Tab = 'transcript' | 'refine'

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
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
  const [activeTab, setActiveTab] = useState<Tab>('transcript')
  const [isInserting, setIsInserting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [recovered, setRecovered] = useState(false)

  // Refine chat state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [isChatLoading, setIsChatLoading] = useState(false)
  const [refinedBlocks, setRefinedBlocks] = useState<Array<{ tag: string; html: string }> | null>(null)
  const [isInsertingRefined, setIsInsertingRefined] = useState(false)

  const transcriptScrollRef = useRef<HTMLDivElement>(null)
  const chatScrollRef = useRef<HTMLDivElement>(null)
  const chatInputRef = useRef<HTMLTextAreaElement>(null)

  // Auto-scroll transcript
  useEffect(() => {
    if (transcriptScrollRef.current) {
      transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight
    }
  }, [segments])

  // Auto-scroll chat
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight
    }
  }, [chatMessages])

  // Session recovery on mount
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
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleStart = useCallback(async () => {
    setActionError(null)
    setRecovered(false)
    setRefinedBlocks(null)
    setChatMessages([])
    const session = await createTranscriptionSession(documentId)
    onSessionChange(session.id)
    onStartRecording()
    await recorder.start()
  }, [documentId, onSessionChange, onStartRecording, recorder])

  const handleStop = useCallback(async () => {
    recorder.stop()
    onStopRecording()
    if (sessionId) await updateSessionStatus(sessionId, 'stopped')
  }, [recorder, onStopRecording, sessionId])

  const handlePause = useCallback(async () => {
    recorder.pause()
    if (sessionId) await updateSessionStatus(sessionId, 'paused')
  }, [recorder, sessionId])

  const handleResume = useCallback(async () => {
    recorder.resume()
    if (sessionId) await updateSessionStatus(sessionId, 'recording')
  }, [recorder, sessionId])

  const handleDiscard = useCallback(async () => {
    if (recorder.isRecording) recorder.stop()
    if (sessionId) await deleteSession(sessionId)
    onSessionChange(null)
    onStartRecording()
    setRecovered(false)
    setRefinedBlocks(null)
    setChatMessages([])
  }, [recorder, sessionId, onSessionChange, onStartRecording])

  /** Insert raw transcript as paragraphs. */
  const handleInsertRaw = useCallback(async () => {
    const uninserted = segments.filter((s) => !s.inserted)
    if (uninserted.length === 0) return
    setIsInserting(true)
    setActionError(null)
    try {
      await onInsertBlocks(uninserted.map((s) => ({ tag: 'p', html: s.text })))
      for (const s of uninserted) onSegmentInserted(s.index)
    } catch {
      setActionError('Insert failed. Try again.')
    } finally {
      setIsInserting(false)
    }
  }, [segments, onInsertBlocks, onSegmentInserted])

  /** Send a chat message to refine the transcript. */
  const handleChatSend = useCallback(async () => {
    const msg = chatInput.trim()
    if (!msg || segments.length === 0) return
    setChatInput('')
    setRefinedBlocks(null)

    const rawTranscript = segments.map((s) => s.text).join('\n')
    const newMessages: ChatMessage[] = [...chatMessages, { role: 'user', content: msg }]
    setChatMessages(newMessages)
    setIsChatLoading(true)

    try {
      const res = await fetch('/api/transcribe/cleanup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId,
          sessionId,
          rawTranscript,
          // Pass chat history so the AI has context of the conversation
          chatHistory: newMessages,
          userInstruction: msg,
        }),
      })

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(data.error || `Failed (${res.status}).`)
      }

      const { blocks, summary } = (await res.json()) as {
        blocks: Array<{ tag: string; html: string }>
        summary?: string
      }

      if (!blocks || blocks.length === 0) {
        throw new Error('AI returned no content.')
      }

      const aiResponse = summary || `Done — ${blocks.length} blocks ready to insert. Click "Insert into Document" below to add them.`
      setChatMessages((prev) => [...prev, { role: 'assistant', content: aiResponse }])
      setRefinedBlocks(blocks)
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Error: ${err instanceof Error ? err.message : 'Something went wrong.'}` },
      ])
    } finally {
      setIsChatLoading(false)
    }
  }, [chatInput, segments, chatMessages, documentId, sessionId])

  /** Insert the refined blocks into the document. */
  const handleInsertRefined = useCallback(async () => {
    if (!refinedBlocks) return
    setIsInsertingRefined(true)
    try {
      await onInsertBlocks(refinedBlocks)
      for (const s of segments) onSegmentInserted(s.index)
      setChatMessages((prev) => [
        ...prev,
        { role: 'assistant', content: '✓ Inserted into document.' },
      ])
      setRefinedBlocks(null)
    } catch {
      setActionError('Insert failed. Try again.')
    } finally {
      setIsInsertingRefined(false)
    }
  }, [refinedBlocks, onInsertBlocks, segments, onSegmentInserted])

  const handleChatKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleChatSend()
      }
    },
    [handleChatSend],
  )

  const hasTranscript = segments.length > 0
  const uninsertedCount = segments.filter((s) => !s.inserted).length
  const allInserted = hasTranscript && uninsertedCount === 0
  const busy = isInserting || isInsertingRefined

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

      {/* Error */}
      {recorder.error && (
        <div
          className="flex items-start gap-2 border-b px-4 py-3 text-sm text-destructive"
          style={{ borderColor: 'var(--border)' }}
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <div>
            <p>{recorder.error}</p>
            <button onClick={handleStart} className="mt-1 text-xs underline hover:no-underline">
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
          <button onClick={handleDiscard} className="text-destructive hover:underline">Discard</button>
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

      {/* Tabs — only show when there's a transcript */}
      {hasTranscript && (
        <div
          className="flex border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <button
            onClick={() => setActiveTab('transcript')}
            className={`flex-1 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === 'transcript'
                ? 'border-b-2 border-foreground text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Transcript
          </button>
          <button
            onClick={() => setActiveTab('refine')}
            className={`flex-1 px-3 py-2 text-xs font-medium transition-colors ${
              activeTab === 'refine'
                ? 'border-b-2 border-foreground text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Refine
          </button>
        </div>
      )}

      {/* ── Transcript tab ──────────────────────────────────────────── */}
      {(activeTab === 'transcript' || !hasTranscript) && (
        <>
          <ScrollArea className="flex-1">
            <div ref={transcriptScrollRef} className="space-y-2 p-4">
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
                    style={seg.inserted ? undefined : { borderColor: 'var(--border)' }}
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

          {/* Transcript footer */}
          {hasTranscript && !recorder.isRecording && !allInserted && (
            <div className="space-y-2 border-t p-4" style={{ borderColor: 'var(--border)' }}>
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
              {actionError && <p className="text-xs text-destructive">{actionError}</p>}
            </div>
          )}

          {allInserted && !recorder.isRecording && (
            <div
              className="flex items-center justify-center gap-2 border-t px-4 py-3 text-sm text-emerald-600"
              style={{ borderColor: 'var(--border)' }}
            >
              <Check className="size-4" />
              Transcript inserted into document
            </div>
          )}
        </>
      )}

      {/* ── Refine tab ──────────────────────────────────────────────── */}
      {activeTab === 'refine' && hasTranscript && (
        <>
          <ScrollArea className="flex-1">
            <div ref={chatScrollRef} className="space-y-3 p-4">
              {/* Initial context hint */}
              {chatMessages.length === 0 && (
                <div className="rounded-lg bg-muted/40 px-3 py-3 text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">Refine your transcript with AI</p>
                  <p className="mt-1">
                    Tell the AI how to structure your transcript. Examples:
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {[
                      'Turn this into meeting notes with action items',
                      'Summarize the key points in 3 bullets',
                      'Clean up the grammar and organize by topic',
                      'Extract all decisions and next steps',
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => {
                          setChatInput(suggestion)
                          chatInputRef.current?.focus()
                        }}
                        className="block w-full rounded border px-2 py-1.5 text-left text-xs transition-colors hover:bg-muted/60"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Chat messages */}
              {chatMessages.map((msg, i) => (
                <div
                  key={i}
                  className={`rounded-lg px-3 py-2.5 text-sm ${
                    msg.role === 'user'
                      ? 'ml-6 bg-foreground text-background'
                      : 'mr-6 border bg-card'
                  }`}
                  style={msg.role === 'assistant' ? { borderColor: 'var(--border)' } : undefined}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                </div>
              ))}

              {isChatLoading && (
                <div className="mr-6 flex items-center gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm text-muted-foreground" style={{ borderColor: 'var(--border)' }}>
                  <Loader2 className="size-3 animate-spin" />
                  Thinking…
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Insert refined blocks button */}
          {refinedBlocks && (
            <div className="border-t p-3" style={{ borderColor: 'var(--border)' }}>
              <button
                onClick={handleInsertRefined}
                disabled={isInsertingRefined}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {isInsertingRefined ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Plus className="size-4" />
                )}
                {isInsertingRefined
                  ? 'Inserting…'
                  : `Insert into Document (${refinedBlocks.length} blocks)`}
              </button>
            </div>
          )}

          {/* Chat input */}
          <div className="border-t p-3" style={{ borderColor: 'var(--border)' }}>
            <div
              className="flex items-end gap-2 rounded-lg border bg-background px-3 py-2"
              style={{ borderColor: 'var(--border)' }}
            >
              <textarea
                ref={chatInputRef}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleChatKeyDown}
                placeholder="How should the transcript be structured?"
                rows={1}
                className="flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                style={{ maxHeight: '120px' }}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement
                  target.style.height = 'auto'
                  target.style.height = Math.min(target.scrollHeight, 120) + 'px'
                }}
              />
              <button
                onClick={handleChatSend}
                disabled={!chatInput.trim() || isChatLoading || segments.length === 0}
                className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:opacity-30"
              >
                <Send className="size-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CircleStop,
  Headphones,
  Mic,
  MicOff,
  Send,
  Volume2,
  X,
} from 'lucide-react'
import type { AttachedSource } from '@/components/chat/source-picker'
import { resolveAttachedSourcesForContext } from '@/lib/actions/sources'
import { searchLibraryForVoice } from '@/lib/actions/docsmith-library-voice'
import {
  DocsmithRealtimeSession,
  type DocsmithTranscriptEntry,
  type DocsmithVoiceStatus,
} from '@/lib/realtime/docsmith-realtime'
import { cn } from '@/lib/utils'
import {
  DocsmithCharacter,
  DocsmithPaperclipMark,
  docsmithStatusLabel,
} from './docsmith-character'

type LibraryVoiceModeProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  startRequest?: number
  isAuthenticated: boolean
  indexedDocumentCount?: number
  contextSources?: AttachedSource[]
  onCreateDocument: (input: {
    title: string
    html: string
  }) => Promise<unknown>
}

const STATUS_COPY: Record<DocsmithVoiceStatus, string> = {
  idle: 'Ready to talk',
  connecting: 'Joining your library',
  reconnecting: 'Refreshing the voice session',
  listening: 'Listening — take your time',
  thinking: 'Thinking with your documents',
  speaking: 'Talking',
  working: 'Working with your library',
  muted: 'Microphone muted',
  interrupted: 'Stopped — listening again',
  error: 'Voice mode needs attention',
}

function asError(cause: unknown) {
  return cause instanceof Error ? cause : new Error(String(cause))
}

function StatusDot({ status }: { status: DocsmithVoiceStatus }) {
  return (
    <span
      className={cn(
        'size-2 shrink-0 rounded-full',
        status === 'error'
          ? 'bg-red-500'
          : status === 'idle' || status === 'muted'
            ? 'bg-amber-500'
            : status === 'listening'
              ? 'bg-emerald-500'
              : 'animate-pulse bg-blue-500',
      )}
      aria-hidden="true"
    />
  )
}

export function DocsmithLibraryVoiceMode({
  open,
  onOpenChange,
  startRequest = 0,
  isAuthenticated,
  indexedDocumentCount = 0,
  contextSources = [],
  onCreateDocument,
}: LibraryVoiceModeProps) {
  const [status, setStatus] = useState<DocsmithVoiceStatus>('idle')
  const [running, setRunning] = useState(false)
  const [muted, setMuted] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [assistantCaption, setAssistantCaption] = useState('')
  const [transcript, setTranscript] = useState<DocsmithTranscriptEntry[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const sessionRef = useRef<DocsmithRealtimeSession | null>(null)
  const handledStartRequestRef = useRef(startRequest)

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        'html-docs:docsmith-voice:library',
      )
      if (!saved) return
      const parsed = JSON.parse(saved) as DocsmithTranscriptEntry[]
      if (Array.isArray(parsed)) {
        queueMicrotask(() => setTranscript(parsed.slice(-80)))
      }
    } catch {
      // Voice works without device-local transcript storage.
    }
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'html-docs:docsmith-voice:library',
        JSON.stringify(transcript.slice(-80)),
      )
    } catch {
      // Private browsing may disable localStorage.
    }
  }, [transcript])

  const stop = useCallback(async () => {
    const session = sessionRef.current
    sessionRef.current = null
    if (session) await session.stop()
    setRunning(false)
    setMuted(false)
    setAudioLevel(0)
    setAssistantCaption('')
  }, [])

  useEffect(() => {
    return () => {
      void sessionRef.current?.stop()
      sessionRef.current = null
    }
  }, [])

  const start = useCallback(async () => {
    if (sessionRef.current || !isAuthenticated) return
    setError(null)

    const session = new DocsmithRealtimeSession({
      documentId: null,
      documentTitle: 'Your HTML Docs library',
      editorEngine: 'regions',
      canEdit: false,
      scope: 'library',
      getDocumentContext: async () => {
        const attachedContext = contextSources.length
          ? await resolveAttachedSourcesForContext(contextSources)
          : ''
        return [
          `${indexedDocumentCount} indexed documents are currently searchable in the host's personal library.`,
          attachedContext,
        ]
          .filter(Boolean)
          .join('\n\n')
      },
      executeTool: async (name, argumentsValue) => {
        const args =
          argumentsValue && typeof argumentsValue === 'object'
            ? (argumentsValue as Record<string, unknown>)
            : {}
        if (name === 'search_my_documents') {
          const query = typeof args.query === 'string' ? args.query : ''
          return searchLibraryForVoice(query)
        }
        if (name === 'create_document') {
          const title = typeof args.title === 'string' ? args.title.trim() : ''
          const html = typeof args.html === 'string' ? args.html.trim() : ''
          if (!title || !html) {
            return { ok: false, error: 'A title and document body are required.' }
          }
          const result = await onCreateDocument({ title, html })
          return { ok: true, title, result }
        }
        return { ok: false, error: `Unknown library tool: ${name}` }
      },
      onStatus: setStatus,
      onTranscript: setTranscript,
      onAssistantCaption: setAssistantCaption,
      onAudioLevel: setAudioLevel,
      onToolActivity: (_name, phase) => {
        if (phase === 'started') setStatus('working')
      },
      onError: (cause) => setError(cause.message),
    })

    sessionRef.current = session
    setRunning(true)
    try {
      await session.start()
    } catch (cause) {
      sessionRef.current = null
      setRunning(false)
      setError(asError(cause).message)
    }
  }, [contextSources, indexedDocumentCount, isAuthenticated, onCreateDocument])

  useEffect(() => {
    if (!open || !isAuthenticated) return
    if (startRequest <= handledStartRequestRef.current) return
    handledStartRequestRef.current = startRequest
    const frame = requestAnimationFrame(() => void start())
    return () => cancelAnimationFrame(frame)
  }, [isAuthenticated, open, start, startRequest])

  const toggleMute = useCallback(() => {
    const next = !muted
    setMuted(next)
    sessionRef.current?.setMuted(next)
  }, [muted])

  const sendText = useCallback(() => {
    const value = draft.trim()
    if (!value) return
    try {
      sessionRef.current?.sendText(value)
      setDraft('')
    } catch (cause) {
      setError(asError(cause).message)
    }
  }, [draft])

  if (!open) {
    return running ? (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/95 py-1.5 pl-1.5 pr-4 text-left shadow-[0_16px_45px_rgba(30,72,115,0.25)] transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal dark:border-blue-900 dark:bg-slate-950/95"
        aria-label="Open Docsmith voice mode"
      >
        <DocsmithCharacter
          status={status}
          audioLevel={audioLevel}
          className="h-14 w-14"
        />
        <span>
          <span className="block text-xs font-semibold text-foreground">
            Docsmith
          </span>
          <span className="block text-xs text-muted-foreground">
            {docsmithStatusLabel(status)}
          </span>
        </span>
      </button>
    ) : null
  }

  return (
    <section
      className="fixed bottom-4 right-4 z-[70] flex max-h-[calc(100vh-2rem)] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[26px] border border-blue-200/70 bg-white/95 shadow-[0_24px_80px_rgba(24,60,98,0.3)] dark:border-blue-900/70 dark:bg-slate-950/95"
      aria-label="Docsmith voice mode"
    >
      <header className="flex items-center justify-between border-b border-blue-100/80 bg-blue-50/70 px-4 py-3 dark:border-blue-950 dark:bg-blue-950/40">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-white shadow-sm ring-1 ring-blue-100 dark:bg-slate-900 dark:ring-blue-900">
            <DocsmithPaperclipMark className="h-8 w-7" />
          </span>
          <div>
            <h2 className="text-sm font-semibold leading-tight text-foreground">
              Docsmith Voice
            </h2>
            <p className="text-xs text-muted-foreground">
              Same assistant · library-wide conversation
            </p>
            {contextSources.length > 0 && (
              <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
                {contextSources.length} linked source
                {contextSources.length === 1 ? '' : 's'} in context
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="rounded-full p-2 text-muted-foreground transition hover:bg-black/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal dark:hover:bg-white/10"
          aria-label={running ? 'Collapse voice mode' : 'Close voice mode'}
        >
          {running ? <ChevronDown className="size-4" /> : <X className="size-4" />}
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
        <div className="relative mx-auto mt-1 h-44 w-52 shrink-0">
          <DocsmithCharacter
            status={status}
            audioLevel={audioLevel}
            className="h-44 w-52"
          />
        </div>

        <div className="relative z-10 -mt-2 flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-blue-100/80 bg-blue-50/95 px-4 py-3 text-center dark:border-blue-950 dark:bg-blue-950/90">
          {assistantCaption ? (
            <p className="line-clamp-3 text-sm leading-relaxed text-foreground">
              {assistantCaption}
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 dark:text-blue-300">
                <StatusDot status={status} />
                {STATUS_COPY[status]}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {running
                  ? 'Ask across your documents, brainstorm naturally, or create a new page without leaving the conversation.'
                  : 'Talk to the same Docsmith that works beside you in the editor.'}
              </p>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-950 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="mt-3 flex items-center justify-center gap-2">
          {!running ? (
            isAuthenticated ? (
              <button
                type="button"
                onClick={() => void start()}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                <Mic className="size-4" />
                Start voice
              </button>
            ) : (
              <a
                href="/auth/login?redirect=%2Fchat"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                <Mic className="size-4" />
                Sign in for voice
              </a>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                className={cn(
                  'grid size-10 place-items-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal',
                  muted
                    ? 'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950'
                    : 'border-border bg-background text-foreground hover:bg-muted',
                )}
                title={muted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {muted ? <MicOff className="size-4" /> : <Mic className="size-4" />}
              </button>
              <button
                type="button"
                onClick={() => sessionRef.current?.interrupt()}
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                <Volume2 className="size-4" />
                Interrupt
              </button>
              <button
                type="button"
                onClick={() => void stop()}
                className="grid size-10 place-items-center rounded-full bg-red-600 text-white transition hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                title="End voice session"
              >
                <CircleStop className="size-4" />
              </button>
            </>
          )}
        </div>

        {running && (
          <form
            className="mt-3 flex items-center gap-2 rounded-2xl border border-border bg-background p-1.5 pl-3"
            onSubmit={(event) => {
              event.preventDefault()
              sendText()
            }}
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Or type to Docsmith…"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              className="grid size-8 place-items-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              aria-label="Send typed message"
            >
              <Send className="size-3.5" />
            </button>
          </form>
        )}

        {!!transcript.length && (
          <div className="mt-3 overflow-hidden rounded-2xl border border-border">
            <button
              type="button"
              onClick={() => setShowTranscript((value) => !value)}
              className="flex w-full items-center justify-between bg-muted/50 px-3 py-2 text-left text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-citron-signal"
            >
              <span className="flex items-center gap-2">
                <Headphones className="size-3.5 text-blue-600" />
                Conversation · {transcript.length} turns
              </span>
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform',
                  showTranscript && 'rotate-180',
                )}
              />
            </button>
            {showTranscript && (
              <div className="max-h-48 space-y-2 overflow-y-auto bg-background p-3">
                {transcript.map((entry) => (
                  <div
                    key={entry.id}
                    className={cn(
                      'rounded-xl px-3 py-2 text-xs leading-relaxed',
                      entry.role === 'assistant'
                        ? 'mr-5 bg-blue-50 text-blue-950 dark:bg-blue-950/35 dark:text-blue-100'
                        : 'ml-5 bg-muted text-foreground',
                    )}
                  >
                    <span className="mb-0.5 block text-xs font-semibold uppercase tracking-wide opacity-60">
                      {entry.role === 'assistant' ? 'Docsmith' : 'You'}
                    </span>
                    {entry.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

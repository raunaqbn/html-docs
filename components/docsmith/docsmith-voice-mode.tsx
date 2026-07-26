'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronDown,
  CircleStop,
  Headphones,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { createComment } from '@/lib/actions/comments'
import { applyChatEdit, insertChatBlocks } from '@/lib/actions/chat'
import {
  prepareStructuredProposalAcceptance,
  resolveStructuredProposal,
} from '@/lib/actions/structured-transactions'
import { getDocumentForChat } from '@/lib/ai/document-context'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import {
  DocsmithRealtimeSession,
  type DocsmithTranscriptEntry,
  type DocsmithVoiceStatus,
} from '@/lib/realtime/docsmith-realtime'
import type {
  StructuredCommand,
  StructuredDocumentTheme,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import {
  DocsmithCharacter,
  DocsmithPaperclipMark,
  docsmithStatusLabel,
} from './docsmith-character'

type CursorPosition = {
  x: number
  y: number
  activity: string
  pulse: number
}

type VoiceModeProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  startRequest?: number
  documentId: string
  documentTitle: string
  editorEngine: 'regions' | 'structured'
  isAuthenticated: boolean
  canEdit: boolean
  currentSelection?: { regionKey: string; text: string } | null
  activeRegionKey?: string | null
  shadowRoot: ShadowRoot | null
  scrollRef: RefObject<HTMLDivElement | null>
  getRegionContent?: (regionKey: string) => string | undefined
  onRegionPatched?: (regionKey: string, newHtml: string) => void
  onBlocksInserted?: (result: {
    newHtml: string
    newRegions: Array<{ region_key: string; content: string }>
  }) => void
  onCommentsAdded?: () => void
  onStructuredProposalAccept?: (proposal: {
    commands: StructuredCommand[]
    targetChecks: StructuredTargetCheck[]
    acceptedCommandIndexes?: number[]
  }) => Promise<{
    applied: boolean
    appliedCommandIndexes: number[]
    conflicts: unknown[]
    theme: StructuredDocumentTheme
  }>
  presenceEnabled: boolean
  presenceSelfId: string
}

const INSERT_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
  'ul',
  'ol',
  'li',
  'pre',
  'hr',
  'div',
  'table',
])

const STATUS_COPY: Record<DocsmithVoiceStatus, string> = {
  idle: 'Ready to brainstorm',
  connecting: 'Joining the document',
  reconnecting: 'Refreshing the voice session',
  listening: 'Listening — take your time',
  thinking: 'Thinking with the document',
  speaking: 'Talking',
  working: 'Working in the document',
  muted: 'Microphone muted',
  interrupted: 'Stopped — listening again',
  error: 'Voice mode needs attention',
}

export function DocsmithVoiceMode({
  open,
  onOpenChange,
  startRequest = 0,
  documentId,
  documentTitle,
  editorEngine,
  isAuthenticated,
  canEdit,
  currentSelection,
  activeRegionKey,
  shadowRoot,
  scrollRef,
  getRegionContent,
  onRegionPatched,
  onBlocksInserted,
  onCommentsAdded,
  onStructuredProposalAccept,
  presenceEnabled,
  presenceSelfId,
}: VoiceModeProps) {
  const [status, setStatus] = useState<DocsmithVoiceStatus>('idle')
  const [running, setRunning] = useState(false)
  const [muted, setMuted] = useState(false)
  const [audioLevel, setAudioLevel] = useState(0)
  const [assistantCaption, setAssistantCaption] = useState('')
  const [transcript, setTranscript] = useState<DocsmithTranscriptEntry[]>([])
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const [agentCursor, setAgentCursor] = useState<CursorPosition | null>(null)
  const [cursorPortalTarget, setCursorPortalTarget] =
    useState<HTMLDivElement | null>(null)
  const sessionRef = useRef<DocsmithRealtimeSession | null>(null)
  const handledStartRequestRef = useRef(startRequest)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)
  const currentSelectionRef = useRef(currentSelection)
  const activeRegionRef = useRef(activeRegionKey)
  const shadowRootRef = useRef(shadowRoot)
  const getRegionContentRef = useRef(getRegionContent)

  useEffect(() => {
    currentSelectionRef.current = currentSelection
    activeRegionRef.current = activeRegionKey
    shadowRootRef.current = shadowRoot
    getRegionContentRef.current = getRegionContent
  }, [activeRegionKey, currentSelection, getRegionContent, shadowRoot])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setCursorPortalTarget(scrollRef.current)
    })
    return () => cancelAnimationFrame(frame)
  }, [running, scrollRef])

  const agentId = useMemo(
    () => `docsmith:${presenceSelfId}`,
    [presenceSelfId],
  )
  const agentChannelRef = useRef<ReturnType<
    ReturnType<typeof createClient>['channel']
  > | null>(null)

  // Voice transcripts are useful working memory even when the dock is
  // collapsed. Keep a bounded device-local copy; raw audio is never stored.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(
        `html-docs:docsmith-voice:${documentId}`,
      )
      if (!saved) return
      const parsed = JSON.parse(saved) as DocsmithTranscriptEntry[]
      if (Array.isArray(parsed)) {
        queueMicrotask(() => setTranscript(parsed.slice(-80)))
      }
    } catch {
      // A corrupt local transcript should never block the editor.
    }
  }, [documentId])

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `html-docs:docsmith-voice:${documentId}`,
        JSON.stringify(transcript.slice(-80)),
      )
    } catch {
      // Storage can be disabled in private browsing; voice still works.
    }
  }, [documentId, transcript])

  useEffect(() => {
    if (showTranscript) {
      transcriptEndRef.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [assistantCaption, showTranscript, transcript])

  // Join the same Supabase presence topic as human collaborators under a
  // separate identity. Other viewers see Docsmith in the avatar stack and
  // receive its cursor broadcasts exactly like another participant.
  useEffect(() => {
    if (!running || !presenceEnabled) return
    const supabase = createClient()
    const channel = supabase.channel(`presence:doc:${documentId}`, {
      config: {
        presence: { key: agentId },
        broadcast: { self: false },
      },
    })
    agentChannelRef.current = channel
    channel.subscribe((channelStatus: string) => {
      if (channelStatus !== 'SUBSCRIBED') return
      void channel.track({
        userId: agentId,
        name: 'Docsmith',
        color: '#2876d2',
        avatarUrl: null,
        isAgent: true,
        online_at: new Date().toISOString(),
      })
    })
    return () => {
      agentChannelRef.current = null
      void channel.untrack()
      void supabase.removeChannel(channel)
    }
  }, [agentId, documentId, presenceEnabled, running])

  useEffect(() => {
    if (!agentCursor || !presenceEnabled) return
    void agentChannelRef.current?.send({
      type: 'broadcast',
      event: 'cursor',
      payload: {
        userId: agentId,
        x: agentCursor.x,
        y: agentCursor.y,
      },
    })
  }, [agentCursor, agentId, presenceEnabled])

  useEffect(
    () => () => {
      const session = sessionRef.current
      sessionRef.current = null
      if (session) void session.stop()
    },
    [],
  )

  const getContext = useCallback(async () => {
    const context = await getDocumentForChat(
      documentId,
      documentTitle,
      editorEngine,
    )
    const selection = currentSelectionRef.current
    const focus = activeRegionRef.current
    const awareness = [
      '',
      '═══ LIVE EDITOR AWARENESS ═══',
      selection?.text?.trim()
        ? `Selection: ${selection.regionKey} — "${selection.text.slice(0, 800)}"`
        : 'Selection: none',
      `Cursor focus: ${focus || 'none'}`,
      `Editing permission: ${canEdit ? 'allowed for explicit host requests' : 'read-only'}`,
      '═════════════════════════════',
    ].join('\n')
    return `${context}${awareness}`
  }, [canEdit, documentId, documentTitle, editorEngine])

  const findTargetElement = useCallback(
    (regionKey: string): HTMLElement | null => {
      const escaped = CSS.escape(regionKey)
      if (editorEngine === 'regions') {
        return shadowRootRef.current?.querySelector<HTMLElement>(
          `[data-editable-region="${escaped}"]`,
        ) ?? null
      }
      return (
        scrollRef.current?.querySelector<HTMLElement>(
          `[data-node-id="${escaped}"], [data-structured-node-id="${escaped}"]`,
        ) ?? null
      )
    },
    [editorEngine, scrollRef],
  )

  const moveAgentCursor = useCallback(
    async (
      regionKey: string,
      activity: string,
      scrollIntoView = true,
    ): Promise<boolean> => {
      let element = findTargetElement(regionKey)
      const scroll = scrollRef.current
      if (!element || !scroll) return false
      if (scrollIntoView) {
        element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest',
        })
        await new Promise((resolve) => window.setTimeout(resolve, 180))
        element = findTargetElement(regionKey)
        if (!element) return false
      }
      const target = element.getBoundingClientRect()
      const container = scroll.getBoundingClientRect()
      const next = {
        x:
          target.left -
          container.left +
          scroll.scrollLeft +
          Math.min(Math.max(target.width * 0.72, 28), target.width - 8),
        y:
          target.top -
          container.top +
          scroll.scrollTop +
          Math.min(Math.max(target.height * 0.45, 16), target.height - 5),
        activity,
        pulse: Date.now(),
      }
      setAgentCursor(next)
      return true
    },
    [findTargetElement, scrollRef],
  )

  const applyStructuredCommands = useCallback(
    async (argumentsValue: Record<string, unknown>) => {
      if (!onStructuredProposalAccept) {
        throw new Error('The structured editor is not ready.')
      }
      const commands = argumentsValue.commands
      const explanation = asString(argumentsValue.explanation, 'explanation')
      if (!Array.isArray(commands) || commands.length < 1 || commands.length > 50) {
        throw new Error('Docsmith supplied an invalid structured command set.')
      }
      const toolCallId = `voice-${crypto.randomUUID()}`
      const prepared = await prepareStructuredProposalAcceptance(
        documentId,
        toolCallId,
        {
          commands: commands as StructuredCommand[],
          explanation,
        },
      )
      if (!prepared.ok) throw new Error(prepared.error)

      const firstTarget = firstStructuredTarget(
        prepared.proposal.commands[0],
      )
      if (firstTarget) {
        await moveAgentCursor(firstTarget, 'Editing this block')
      }
      const result = await onStructuredProposalAccept({
        commands: prepared.proposal.commands,
        targetChecks: prepared.proposal.targetChecks,
      })
      const fullyApplied =
        result.applied &&
        result.appliedCommandIndexes.length === prepared.proposal.commands.length
      await resolveStructuredProposal(documentId, prepared.proposal.id, {
        status: !result.applied
          ? 'conflicted'
          : fullyApplied
            ? 'accepted'
            : 'partially_accepted',
        appliedCommandIndexes: result.appliedCommandIndexes,
        conflicts: result.conflicts,
        theme: result.theme,
      })
      if (!result.applied) {
        throw new Error(
          'The document changed while Docsmith was editing. No commands were applied.',
        )
      }
      return {
        ok: true,
        appliedCommandIndexes: result.appliedCommandIndexes,
        conflicts: result.conflicts,
      }
    },
    [
      documentId,
      moveAgentCursor,
      onStructuredProposalAccept,
    ],
  )

  const executeTool = useCallback(
    async (name: string, rawArguments: unknown) => {
      const args = asRecord(rawArguments)
      switch (name) {
        case 'read_document':
          return {
            ok: true,
            editorEngine,
            document: await getContext(),
          }
        case 'get_editor_focus':
          return {
            ok: true,
            activeRegionKey: activeRegionRef.current,
            selection: currentSelectionRef.current,
          }
        case 'focus_region': {
          const regionKey = asString(args.regionKey, 'regionKey')
          const reason = asString(args.reason, 'reason')
          const found = await moveAgentCursor(regionKey, reason)
          return found
            ? { ok: true, regionKey }
            : { ok: false, error: `Region "${regionKey}" is not visible.` }
        }
        case 'replace_region': {
          if (!canEdit || editorEngine !== 'regions') {
            throw new Error('Region editing is not available in this session.')
          }
          const regionKey = asString(args.regionKey, 'regionKey')
          const newHtml = asString(args.newHtml, 'newHtml', true)
          const rationale = asString(args.rationale, 'rationale')
          const expectedContent = getRegionContentRef.current?.(regionKey)
          if (expectedContent === undefined) {
            throw new Error(
              `Region "${regionKey}" changed or is no longer available.`,
            )
          }
          await moveAgentCursor(regionKey, 'Rewriting this block')
          const result = await applyChatEdit(
            documentId,
            regionKey,
            newHtml,
            expectedContent,
          )
          if (!result.ok) throw new Error(result.error)
          onRegionPatched?.(regionKey, result.content)
          return { ok: true, regionKey, rationale }
        }
        case 'insert_blocks': {
          if (!canEdit || editorEngine !== 'regions') {
            throw new Error('Block insertion is not available in this session.')
          }
          const afterRegionKey = asString(
            args.afterRegionKey,
            'afterRegionKey',
          )
          const rationale = asString(args.rationale, 'rationale')
          const blocks = parseBlocks(args.blocks)
          await moveAgentCursor(afterRegionKey, 'Adding content here')
          const result = await insertChatBlocks(
            documentId,
            afterRegionKey,
            blocks,
          )
          if (!result.ok) throw new Error(result.error)
          onBlocksInserted?.({
            newHtml: result.newHtml,
            newRegions: result.newRegions,
          })
          const finalKey = result.insertedKeys.at(-1)
          if (finalKey) {
            window.setTimeout(
              () => void moveAgentCursor(finalKey, 'Added this content', false),
              80,
            )
          }
          return {
            ok: true,
            insertedKeys: result.insertedKeys,
            rationale,
          }
        }
        case 'apply_structured_commands':
          if (!canEdit || editorEngine !== 'structured') {
            throw new Error(
              'Structured editing is not available in this session.',
            )
          }
          return applyStructuredCommands(args)
        case 'add_comment': {
          if (!canEdit) throw new Error('Commenting is not available.')
          const regionKey = asString(args.regionKey, 'regionKey')
          const selectedText = asString(args.selectedText, 'selectedText')
          const comment = asString(args.comment, 'comment')
          await moveAgentCursor(regionKey, 'Leaving a review note')
          const result = await createComment(
            documentId,
            regionKey,
            comment,
            undefined,
            selectedText,
          )
          if (!result.ok) throw new Error(result.error)
          onCommentsAdded?.()
          return { ok: true, commentId: result.comment.id, regionKey }
        }
        default:
          throw new Error(`Unknown Docsmith tool: ${name}`)
      }
    },
    [
      applyStructuredCommands,
      canEdit,
      documentId,
      editorEngine,
      getContext,
      moveAgentCursor,
      onBlocksInserted,
      onCommentsAdded,
      onRegionPatched,
    ],
  )

  const start = useCallback(async () => {
    if (sessionRef.current) return
    setError(null)
    setRunning(true)
    setStatus('connecting')
    const session = new DocsmithRealtimeSession({
      documentId,
      documentTitle,
      editorEngine,
      canEdit,
      getDocumentContext: getContext,
      executeTool,
      onStatus: setStatus,
      onTranscript: setTranscript,
      onAssistantCaption: setAssistantCaption,
      onAudioLevel: setAudioLevel,
      onToolActivity: (name, phase, argumentsValue) => {
        if (phase === 'failed') {
          toast.error(`Docsmith couldn't finish ${friendlyToolName(name)}.`)
          return
        }
        if (phase === 'completed' && name !== 'read_document') {
          toast.success(`${friendlyToolName(name)} complete.`)
        }
        if (phase === 'started') {
          const key = targetKeyForTool(argumentsValue)
          if (key) {
            void moveAgentCursor(key, friendlyToolName(name))
          }
        }
      },
      onError: (cause) => {
        setError(cause.message)
        setStatus('error')
      },
    })
    sessionRef.current = session
    const firstTarget =
      currentSelectionRef.current?.regionKey || activeRegionRef.current
    if (firstTarget) {
      void moveAgentCursor(firstTarget, 'Joining you here', false)
    }
    try {
      await session.start()
    } catch {
      sessionRef.current = null
      setRunning(false)
    }
  }, [
    canEdit,
    documentId,
    documentTitle,
    editorEngine,
    executeTool,
    getContext,
    moveAgentCursor,
  ])

  const stop = useCallback(async () => {
    const session = sessionRef.current
    sessionRef.current = null
    if (session) await session.stop()
    setRunning(false)
    setMuted(false)
    setAgentCursor(null)
    setAssistantCaption('')
    setAudioLevel(0)
    setStatus('idle')
  }, [])

  useEffect(() => {
    if (
      !open ||
      !isAuthenticated ||
      startRequest <= 0 ||
      handledStartRequestRef.current === startRequest
    ) {
      return
    }
    handledStartRequestRef.current = startRequest
    const frame = requestAnimationFrame(() => {
      if (!sessionRef.current) {
        void start()
      }
    })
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

  const cursorPortal =
    running &&
    !presenceEnabled &&
    agentCursor &&
    cursorPortalTarget
      ? createPortal(
          <AgentCursorOverlay cursor={agentCursor} />,
          cursorPortalTarget,
        )
      : null

  if (!open) {
    return (
      <>
        {cursorPortal}
        {running && (
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="fixed bottom-5 right-5 z-[70] flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/95 py-1.5 pl-1.5 pr-4 text-left shadow-[0_16px_45px_rgba(30,72,115,0.25)] backdrop-blur-md transition hover:-translate-y-0.5 dark:border-blue-900 dark:bg-slate-950/95"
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
              <span className="block text-[11px] text-muted-foreground">
                {docsmithStatusLabel(status)}
              </span>
            </span>
          </button>
        )}
      </>
    )
  }

  return (
    <>
      {cursorPortal}
      <section
        className="fixed bottom-4 right-4 z-[70] flex max-h-[calc(100vh-2rem)] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-[26px] border border-blue-200/70 bg-white/95 shadow-[0_24px_80px_rgba(24,60,98,0.3)] backdrop-blur-xl dark:border-blue-900/70 dark:bg-slate-950/95"
        aria-label="Docsmith voice mode"
      >
        <header className="flex items-center justify-between border-b border-blue-100/80 bg-gradient-to-r from-blue-50 via-white to-amber-50/70 px-4 py-3 dark:border-blue-950 dark:from-blue-950/70 dark:via-slate-950 dark:to-amber-950/30">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-white shadow-sm ring-1 ring-blue-100 dark:bg-slate-900 dark:ring-blue-900">
              <DocsmithPaperclipMark className="h-8 w-7" />
            </span>
            <div>
              <h2 className="text-sm font-semibold leading-tight text-foreground">
                Docsmith Voice
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Live collaborator · {canEdit ? 'can edit with permission' : 'read only'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="rounded-full p-2 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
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

          <div className="-mt-2 flex min-h-[78px] flex-col items-center justify-center rounded-2xl border border-blue-100/80 bg-blue-50/55 px-4 py-3 text-center dark:border-blue-950 dark:bg-blue-950/25">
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
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                  {running
                    ? 'Talk naturally. Interrupt anytime, or ask me to point, rewrite, add, review, or brainstorm.'
                    : 'A low-latency voice partner that reads the live doc and works with a visible collaborator cursor.'}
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
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
                >
                  <Mic className="size-4" />
                  Start voice
                </button>
              ) : (
                <a
                  href={`/auth/login?redirect=${encodeURIComponent(`/documents/${documentId}`)}`}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-blue-600 px-5 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700"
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
                    'grid size-10 place-items-center rounded-full border transition',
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
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-xs font-medium text-foreground transition hover:bg-muted"
                >
                  <Volume2 className="size-4" />
                  Interrupt
                </button>
                <button
                  type="button"
                  onClick={() => void stop()}
                  className="grid size-10 place-items-center rounded-full bg-red-600 text-white transition hover:bg-red-700"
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
                className="grid size-8 place-items-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:opacity-40"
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
                className="flex w-full items-center justify-between bg-muted/50 px-3 py-2 text-left text-xs font-medium text-foreground"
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
                      <span className="mb-0.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">
                        {entry.role === 'assistant' ? (
                          <Sparkles className="size-2.5" />
                        ) : null}
                        {entry.role === 'assistant' ? 'Docsmith' : 'You'}
                      </span>
                      {entry.text}
                    </div>
                  ))}
                  <div ref={transcriptEndRef} />
                </div>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-[10px] leading-relaxed text-muted-foreground/80">
            Audio streams directly to OpenAI over WebRTC and is not stored by HTML Docs.
            The text transcript stays on this device.
          </p>
        </div>
      </section>
    </>
  )
}

function AgentCursorOverlay({ cursor }: { cursor: CursorPosition }) {
  return (
    <div
      className="pointer-events-none absolute left-0 top-0 z-30 transition-transform duration-500 ease-out"
      style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }}
      aria-hidden
    >
      <span
        key={cursor.pulse}
        className="absolute -left-3 -top-3 size-8 animate-ping rounded-full border-2 border-blue-500/50"
      />
      <svg
        width="27"
        height="39"
        viewBox="0 0 27 39"
        fill="none"
      >
        <path
          d="M2 2v23.8l6.7-6.1 4.7 10.7 5.1-2.4-4.5-10.1h9.2L2 2Z"
          fill="#2876d2"
          stroke="white"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
      <div className="absolute left-5 top-5 flex items-center gap-1 whitespace-nowrap rounded-full bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white shadow-lg">
        <DocsmithPaperclipMark className="h-4 w-3.5" />
        Docsmith · {cursor.activity}
      </div>
    </div>
  )
}

function StatusDot({ status }: { status: DocsmithVoiceStatus }) {
  return (
    <span
      className={cn(
        'size-2 rounded-full',
        status === 'speaking' && 'animate-pulse bg-blue-500',
        status === 'listening' && 'animate-pulse bg-emerald-500',
        (status === 'thinking' || status === 'working') &&
          'animate-pulse bg-amber-500',
        status === 'muted' && 'bg-slate-400',
        status === 'error' && 'bg-red-500',
        !['speaking', 'listening', 'thinking', 'working', 'muted', 'error'].includes(
          status,
        ) && 'bg-blue-400',
      )}
    />
  )
}

function friendlyToolName(name: string) {
  const labels: Record<string, string> = {
    read_document: 'Reading document',
    get_editor_focus: 'Checking your cursor',
    focus_region: 'Pointing to a block',
    replace_region: 'Document edit',
    insert_blocks: 'Content insertion',
    apply_structured_commands: 'Structured edit',
    add_comment: 'Review comment',
  }
  return labels[name] || name.replaceAll('_', ' ')
}

function targetKeyForTool(value: unknown) {
  const args = asRecord(value)
  for (const key of ['regionKey', 'afterRegionKey', 'nodeId', 'anchorNodeId']) {
    if (typeof args[key] === 'string') return args[key] as string
  }
  const commands = args.commands
  if (Array.isArray(commands) && commands.length) {
    return firstStructuredTarget(commands[0] as StructuredCommand)
  }
  return null
}

function firstStructuredTarget(command: StructuredCommand | undefined) {
  if (!command) return null
  switch (command.type) {
    case 'replace_text':
    case 'set_node_type':
    case 'set_marks':
    case 'set_node_attributes':
      return command.nodeId
    case 'insert_nodes':
      return command.anchorNodeId
    case 'delete_nodes':
      return command.nodeIds[0] || null
    case 'move_node':
      return command.nodeId
    case 'set_document_theme':
      return null
  }
}

function parseBlocks(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 12) {
    throw new Error('Docsmith supplied an invalid block list.')
  }
  return value.map((block) => {
    const record = asRecord(block)
    const requestedTag = asString(record.tag, 'tag').toLowerCase()
    const tag = INSERT_TAGS.has(requestedTag) ? requestedTag : 'p'
    return {
      tag,
      html: asString(record.html, 'html', true),
    }
  })
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }
  return value as Record<string, unknown>
}

function asString(
  value: unknown,
  label: string,
  allowEmpty = false,
): string {
  if (typeof value !== 'string' || (!allowEmpty && !value.trim())) {
    throw new Error(`Docsmith supplied an invalid ${label}.`)
  }
  return value
}

function asError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error))
}

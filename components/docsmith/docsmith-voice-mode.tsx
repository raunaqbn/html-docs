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
import {
  applyChatEdit,
  insertChatBlocks,
  replaceChatDocumentWithBlocks,
  replaceChatRegionWithBlocks,
} from '@/lib/actions/chat'
import { applyDocsmithRegionCommands } from '@/lib/actions/region-commands'
import {
  prepareStructuredProposalAcceptance,
  resolveStructuredProposal,
} from '@/lib/actions/structured-transactions'
import { getDocumentForChat } from '@/lib/ai/document-context'
import { resolveAttachedSourcesForContext } from '@/lib/actions/sources'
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
import type { RegionCommand } from '@html-docs/editor/regions/types'
import {
  renderDocsmithVisual,
  type DocsmithVisualSpec,
} from '@/lib/docsmith-visuals'
import {
  DocsmithCharacter,
  DocsmithPaperclipMark,
  docsmithStatusLabel,
} from './docsmith-character'
import type { AttachedSource } from '@/components/chat/source-picker'

type CursorPosition = {
  x: number
  y: number
  broadcastX: number
  broadcastY: number
  activity: string
  pulse: number
  phase: CursorPhase
  target: {
    x: number
    y: number
    width: number
    height: number
  }
  broadcastTarget: {
    x: number
    y: number
    width: number
    height: number
  }
  selectionRects: CursorBox[]
  broadcastSelectionRects: CursorBox[]
}

type CursorBox = {
  x: number
  y: number
  width: number
  height: number
}

type CursorPhase =
  | 'navigating'
  | 'reading'
  | 'editing'
  | 'syncing'
  | 'complete'
  | 'error'

type CursorTarget = {
  element: HTMLElement
  container: HTMLElement
  rects?: DOMRect[]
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
  contextSources?: AttachedSource[]
  currentSelection?: {
    regionKey: string
    text: string
    from?: number
    to?: number
  } | null
  activeRegionKey?: string | null
  shadowRoot: ShadowRoot | null
  scrollRef: RefObject<HTMLDivElement | null>
  getRegionContent?: (regionKey: string) => string | undefined
  onBeforeDocumentMutation?: () => Promise<void>
  onRegionPatched?: (
    regionKey: string,
    newHtml: string,
    previousHtml?: string,
  ) => boolean | void | Promise<boolean | void>
  onBlocksInserted?: (result: {
    previousHtml: string
    previousRegions?: Array<{ region_key: string; content: string }>
    newHtml: string
    newRegions: Array<{ region_key: string; content: string }>
  }) => boolean | void | Promise<boolean | void>
  onDocumentReplaced?: (result: {
    newHtml: string
    newRegions: Array<{ region_key: string; content: string }>
  }) => boolean | void | Promise<boolean | void>
  onDocumentRefresh?: () => boolean | void | Promise<boolean | void>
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
  resolveStructuredCursorTarget?: (
    nodeId: string | null,
    range?: { from: number; to: number },
  ) => CursorTarget | null
  presenceEnabled: boolean
  presenceSelfId: string
  broadcastAgentCursor?: (
    agentId: string,
    cursor: {
      x: number
      y: number
      activity: string
      phase: CursorPhase
      selectionRects?: CursorBox[]
    } | null,
  ) => void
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
  contextSources = [],
  currentSelection,
  activeRegionKey,
  shadowRoot,
  scrollRef,
  getRegionContent,
  onBeforeDocumentMutation,
  onRegionPatched,
  onBlocksInserted,
  onDocumentReplaced,
  onDocumentRefresh,
  onCommentsAdded,
  onStructuredProposalAccept,
  resolveStructuredCursorTarget,
  presenceEnabled,
  presenceSelfId,
  broadcastAgentCursor,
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
    useState<HTMLElement | null>(null)
  const sessionRef = useRef<DocsmithRealtimeSession | null>(null)
  const handledStartRequestRef = useRef(startRequest)
  const transcriptEndRef = useRef<HTMLDivElement | null>(null)
  const currentSelectionRef = useRef(currentSelection)
  const activeRegionRef = useRef(activeRegionKey)
  const shadowRootRef = useRef(shadowRoot)
  const getRegionContentRef = useRef(getRegionContent)
  const voiceReadContextRef = useRef<string | null>(null)

  useEffect(() => {
    currentSelectionRef.current = currentSelection
    activeRegionRef.current = activeRegionKey
    shadowRootRef.current = shadowRoot
    getRegionContentRef.current = getRegionContent
  }, [activeRegionKey, currentSelection, getRegionContent, shadowRoot])

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (editorEngine === 'regions') {
        setCursorPortalTarget(scrollRef.current)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [editorEngine, running, scrollRef])

  const agentId = useMemo(
    () => `docsmith:${presenceSelfId}`,
    [presenceSelfId],
  )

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

  useEffect(() => {
    if (!presenceEnabled || !broadcastAgentCursor) return
    broadcastAgentCursor(
      agentId,
      agentCursor
        ? {
            x: agentCursor.broadcastX,
            y: agentCursor.broadcastY,
            activity: agentCursor.activity,
            phase: agentCursor.phase,
            selectionRects: agentCursor.broadcastSelectionRects,
          }
        : null,
    )
  }, [
    agentCursor,
    agentId,
    broadcastAgentCursor,
    presenceEnabled,
  ])

  useEffect(
    () => () => {
      broadcastAgentCursor?.(agentId, null)
    },
    [agentId, broadcastAgentCursor],
  )

  useEffect(
    () => () => {
      const session = sessionRef.current
      sessionRef.current = null
      if (session) void session.stop()
    },
    [],
  )

  const getContext = useCallback(async () => {
    const [context, attachedContext] = await Promise.all([
      getDocumentForChat(
        documentId,
        documentTitle,
        editorEngine,
        { maxChars: 900_000, maxBlockText: 20_000 },
      ),
      resolveAttachedSourcesForContext(contextSources),
    ])
    const selection = currentSelectionRef.current
    const focus = activeRegionRef.current
    const awareness = [
      '',
      '═══ LIVE EDITOR AWARENESS ═══',
      selection?.text?.trim()
        ? `Selection: ${selection.regionKey}${
            typeof selection.from === 'number' &&
            typeof selection.to === 'number'
              ? ` range ${selection.from}:${selection.to}`
              : ''
          } — "${selection.text.slice(0, 800)}"`
        : 'Selection: none',
      `Cursor focus: ${focus || 'none'}`,
      `Editing permission: ${canEdit ? 'allowed for explicit host requests' : 'read-only'}`,
      '═════════════════════════════',
    ].join('\n')
    return `${context}${attachedContext}${awareness}`
  }, [
    canEdit,
    contextSources,
    documentId,
    documentTitle,
    editorEngine,
  ])

  const resolveCursorTarget = useCallback(
    (
      regionKey: string | null,
      range?: { from: number; to: number },
    ): CursorTarget | null => {
      if (editorEngine === 'structured') {
        const resolved = resolveStructuredCursorTarget?.(regionKey, range)
        if (resolved) return resolved
      }

      const container = scrollRef.current
      if (!container) return null
      const escaped = regionKey ? CSS.escape(regionKey) : null
      if (editorEngine === 'regions') {
        const element = escaped
          ? shadowRootRef.current?.querySelector<HTMLElement>(
              `[data-editable-region="${escaped}"]`,
            )
          : shadowRootRef.current?.querySelector<HTMLElement>(
              '[data-editable-region]',
            )
        return element
          ? {
              element,
              container,
              rects: range
                ? visibleRangeRects(element, range.from, range.to)
                : undefined,
            }
          : null
      }
      const element = escaped
        ? container.querySelector<HTMLElement>(
            `[data-id="${escaped}"], [data-node-id="${escaped}"], [data-structured-node-id="${escaped}"]`,
          )
        : container.querySelector<HTMLElement>(
            '[data-id], [data-node-id], [data-structured-node-id]',
          )
      return element ? { element, container } : null
    },
    [
      editorEngine,
      resolveStructuredCursorTarget,
      scrollRef,
    ],
  )

  const moveAgentCursor = useCallback(
    async (
      regionKey: string | null,
      activity: string,
      scrollIntoView = true,
      phase: CursorPhase = 'navigating',
      range?: { from: number; to: number },
    ): Promise<boolean> => {
      let resolved = resolveCursorTarget(regionKey, range)
      if (!resolved) return false
      if (scrollIntoView) {
        resolved.element.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
          inline: 'nearest',
        })
        await new Promise((resolve) => window.setTimeout(resolve, 180))
        resolved = resolveCursorTarget(regionKey, range)
        if (!resolved) return false
      }
      const { element, container } = resolved
      const selectionClientRects = (resolved.rects || []).filter(
        (rect) => rect.width > 0 && rect.height > 0,
      )
      const target =
        unionClientRects(selectionClientRects) || element.getBoundingClientRect()
      const containerBounds = container.getBoundingClientRect()
      const targetBox = {
        x: target.left - containerBounds.left + container.scrollLeft,
        y: target.top - containerBounds.top + container.scrollTop,
        width: Math.max(target.width, 1),
        height: Math.max(target.height, 1),
      }
      const broadcastContainer = scrollRef.current || container
      const broadcastBounds = broadcastContainer.getBoundingClientRect()
      const broadcastTarget = {
        x:
          target.left -
          broadcastBounds.left +
          broadcastContainer.scrollLeft,
        y:
          target.top -
          broadcastBounds.top +
          broadcastContainer.scrollTop,
        width: Math.max(target.width, 1),
        height: Math.max(target.height, 1),
      }
      const broadcastPoint = cursorPointForPhase(broadcastTarget, phase)
      const selectionRects = selectionClientRects.map((rect) => ({
        x: rect.left - containerBounds.left + container.scrollLeft,
        y: rect.top - containerBounds.top + container.scrollTop,
        width: rect.width,
        height: rect.height,
      }))
      const broadcastSelectionRects = selectionClientRects.map((rect) => ({
        x:
          rect.left -
          broadcastBounds.left +
          broadcastContainer.scrollLeft,
        y:
          rect.top -
          broadcastBounds.top +
          broadcastContainer.scrollTop,
        width: rect.width,
        height: rect.height,
      }))
      const next = {
        ...cursorPointForPhase(targetBox, phase),
        broadcastX: broadcastPoint.x,
        broadcastY: broadcastPoint.y,
        activity,
        pulse: Date.now(),
        phase,
        target: targetBox,
        broadcastTarget,
        selectionRects,
        broadcastSelectionRects,
      }
      setCursorPortalTarget(container)
      setAgentCursor(next)
      return true
    },
    [resolveCursorTarget, scrollRef],
  )

  const updateAgentCursor = useCallback(
    (activity: string, phase: CursorPhase) => {
      setAgentCursor((current) => {
        if (!current) return current
        const broadcastPoint = cursorPointForPhase(
          current.broadcastTarget,
          phase,
        )
        return {
          ...current,
          ...cursorPointForPhase(current.target, phase),
          broadcastX: broadcastPoint.x,
          broadcastY: broadcastPoint.y,
          activity,
          phase,
          pulse: Date.now(),
        }
      })
    },
    [],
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

      const firstFocus = firstStructuredCursorFocus(
        prepared.proposal.commands,
      )
      const firstTarget = firstFocus?.nodeId || null
      const firstRange = firstFocus?.range || null
      if (firstTarget) {
        await moveAgentCursor(
          firstTarget,
          'Moving to the first change',
          true,
          'navigating',
          firstRange || undefined,
        )
      }
      updateAgentCursor('Applying structured changes', 'editing')
      await afterNextPaint()
      const result = await onStructuredProposalAccept({
        commands: prepared.proposal.commands,
        targetChecks: prepared.proposal.targetChecks,
      })
      updateAgentCursor('Syncing the document', 'syncing')
      await afterNextPaint()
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
        updateAgentCursor('The document changed first', 'error')
        throw new Error(
          'The document changed while Docsmith was editing. No commands were applied.',
        )
      }
      if (firstTarget) {
        await afterNextPaint()
        await moveAgentCursor(
          firstTarget,
          'Structured edit is live',
          false,
          'complete',
          firstRange || undefined,
        )
      } else {
        updateAgentCursor('Structured edit is live', 'complete')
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
      updateAgentCursor,
    ],
  )

  const executeTool = useCallback(
    async (name: string, rawArguments: unknown) => {
      const args = asRecord(rawArguments)
      switch (name) {
        case 'read_document': {
          await moveAgentCursor(
            currentSelectionRef.current?.regionKey ||
              activeRegionRef.current ||
              null,
            'Reading the live document',
            false,
            'reading',
          )
          const page =
            typeof args.page === 'number' && Number.isInteger(args.page)
              ? Math.min(100, Math.max(1, args.page))
              : 1
          if (page === 1 || !voiceReadContextRef.current) {
            voiceReadContextRef.current = await getContext()
          }
          const document = voiceReadContextRef.current
          const pageChars =
            typeof args.pageChars === 'number' &&
            Number.isInteger(args.pageChars)
              ? Math.min(50_000, Math.max(10_000, args.pageChars))
              : 40_000
          const offset = (page - 1) * pageChars
          const pageContent = document.slice(offset, offset + pageChars)
          return {
            ok: true,
            editorEngine,
            page,
            pageChars,
            totalChars: document.length,
            hasMore: offset + pageChars < document.length,
            nextPage:
              offset + pageChars < document.length ? page + 1 : null,
            document: pageContent,
          }
        }
        case 'get_editor_focus': {
          await moveAgentCursor(
            currentSelectionRef.current?.regionKey ||
              activeRegionRef.current ||
              null,
            'Checking your current focus',
            false,
            'reading',
          )
          return {
            ok: true,
            activeRegionKey: activeRegionRef.current,
            selection: currentSelectionRef.current,
          }
        }
        case 'focus_region': {
          const regionKey = asString(args.regionKey, 'regionKey')
          const reason = asString(args.reason, 'reason')
          const found = await moveAgentCursor(
            regionKey,
            reason,
            true,
            'navigating',
          )
          if (found) updateAgentCursor('Ready at this block', 'complete')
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
          await moveAgentCursor(
            regionKey,
            'Moving to the block',
            true,
            'navigating',
          )
          updateAgentCursor('Reading the current text', 'reading')
          await afterNextPaint()
          updateAgentCursor('Applying the rewrite', 'editing')
          await onBeforeDocumentMutation?.()
          const result = await applyChatEdit(
            documentId,
            regionKey,
            newHtml,
            expectedContent,
          )
          if (!result.ok) {
            updateAgentCursor('The rewrite could not be applied', 'error')
            throw new Error(result.error)
          }
          updateAgentCursor('Refreshing the live document', 'syncing')
          await onRegionPatched?.(
            regionKey,
            result.content,
            result.previousContent,
          )
          await afterNextPaint()
          await moveAgentCursor(
            regionKey,
            'Rewrite is live',
            false,
            'complete',
          )
          return { ok: true, regionKey, rationale }
        }
        case 'apply_region_commands': {
          if (!canEdit || editorEngine !== 'regions') {
            throw new Error('Region formatting is not available in this session.')
          }
          const commands = args.commands
          const explanation = asString(args.explanation, 'explanation')
          if (!Array.isArray(commands) || commands.length < 1 || commands.length > 50) {
            throw new Error('Docsmith supplied an invalid region command set.')
          }
          const typedCommands = commands as RegionCommand[]
          const firstCommand = typedCommands[0]
          await moveAgentCursor(
            firstCommand?.regionKey || null,
            firstCommand?.type === 'set_marks'
              ? 'Selecting the exact text'
              : 'Moving to the first change',
            true,
            firstCommand?.type === 'set_marks' ? 'reading' : 'navigating',
            firstCommand && 'from' in firstCommand && 'to' in firstCommand
              ? { from: firstCommand.from, to: firstCommand.to }
              : undefined,
          )
          updateAgentCursor('Applying precise formatting', 'editing')
          await afterNextPaint()
          await onBeforeDocumentMutation?.()
          const result = await applyDocsmithRegionCommands(
            documentId,
            typedCommands,
          )
          if (!result.ok) {
            updateAgentCursor('The formatting could not be applied', 'error')
            throw new Error(
              result.conflicts[0]?.message ||
                'The document changed before formatting was applied.',
            )
          }
          updateAgentCursor('Syncing the document', 'syncing')
          for (const changed of result.changedRegions) {
            await onRegionPatched?.(changed.regionKey, changed.content)
          }
          if (
            typedCommands.some(
              (command) =>
                command.type === 'set_block_type' ||
                command.type === 'set_block_style',
            )
          ) {
            await onDocumentRefresh?.()
          }
          await afterNextPaint()
          await moveAgentCursor(
            result.focusRegionKey || firstCommand?.regionKey || null,
            'Formatting is live',
            false,
            'complete',
            firstCommand && 'from' in firstCommand && 'to' in firstCommand
              ? { from: firstCommand.from, to: firstCommand.to }
              : undefined,
          )
          return {
            ok: true,
            appliedCommandIndexes: result.appliedCommandIndexes,
            explanation,
          }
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
          await moveAgentCursor(
            afterRegionKey,
            'Moving to the insertion point',
            true,
            'navigating',
          )
          updateAgentCursor('Writing new blocks', 'editing')
          await onBeforeDocumentMutation?.()
          const result = await insertChatBlocks(
            documentId,
            afterRegionKey,
            blocks,
          )
          if (!result.ok) {
            updateAgentCursor('The new blocks could not be added', 'error')
            throw new Error(result.error)
          }
          updateAgentCursor('Refreshing the live document', 'syncing')
          await onBlocksInserted?.({
            previousHtml: result.previousHtml,
            previousRegions: result.previousRegions,
            newHtml: result.newHtml,
            newRegions: result.newRegions,
          })
          const finalKey = result.insertedKeys.at(-1)
          if (finalKey) {
            await afterNextPaint()
            await moveAgentCursor(
              finalKey,
              'New content is live',
              false,
              'complete',
            )
          } else {
            updateAgentCursor('New content is live', 'complete')
          }
          return {
            ok: true,
            insertedKeys: result.insertedKeys,
            rationale,
          }
        }
        case 'replace_region_with_blocks': {
          if (!canEdit || editorEngine !== 'regions') {
            throw new Error('Block replacement is not available in this session.')
          }
          const regionKey = asString(args.regionKey, 'regionKey')
          const rationale = asString(args.rationale, 'rationale')
          const blocks = parseBlocks(args.blocks, 50)
          const expectedContent = getRegionContentRef.current?.(regionKey)
          if (expectedContent === undefined) {
            throw new Error(
              `Region "${regionKey}" changed or is no longer available.`,
            )
          }
          await moveAgentCursor(
            regionKey,
            'Moving to the draft',
            true,
            'navigating',
          )
          updateAgentCursor('Building editable blocks', 'editing')
          await onBeforeDocumentMutation?.()
          const result = await replaceChatRegionWithBlocks(
            documentId,
            regionKey,
            blocks,
            expectedContent,
          )
          if (!result.ok) {
            updateAgentCursor('The draft could not be replaced', 'error')
            throw new Error(result.error)
          }
          updateAgentCursor('Refreshing the live document', 'syncing')
          await onBlocksInserted?.({
            previousHtml: result.previousHtml,
            newHtml: result.newHtml,
            newRegions: result.newRegions,
          })
          const finalKey = result.insertedKeys.at(-1) || regionKey
          await afterNextPaint()
          await moveAgentCursor(
            finalKey,
            'Editable draft is live',
            false,
            'complete',
          )
          return {
            ok: true,
            insertedKeys: result.insertedKeys,
            rationale,
          }
        }
        case 'replace_document_with_blocks': {
          if (!canEdit || editorEngine !== 'regions') {
            throw new Error(
              'Whole-document block replacement is not available in this session.',
            )
          }
          const rationale = asString(args.rationale, 'rationale')
          const blocks = parseBlocks(args.blocks, 300)
          const title =
            typeof args.title === 'string' ? args.title.trim() : undefined
          updateAgentCursor('Reading every block before replacement', 'reading')
          await afterNextPaint()
          updateAgentCursor('Rebuilding the complete document', 'editing')
          await onBeforeDocumentMutation?.()
          const result = await replaceChatDocumentWithBlocks(
            documentId,
            blocks,
            title,
          )
          if (!result.ok) {
            updateAgentCursor('The document replacement was stopped', 'error')
            throw new Error(result.error)
          }
          updateAgentCursor('Loading the rebuilt document', 'syncing')
          await onDocumentReplaced?.({
            newHtml: result.newHtml,
            newRegions: result.newRegions,
          })
          const firstKey = result.newRegions[0]?.region_key || null
          await afterNextPaint()
          if (firstKey) {
            await moveAgentCursor(
              firstKey,
              'Rebuilt document is live',
              false,
              'complete',
            )
          } else {
            updateAgentCursor('Rebuilt document is live', 'complete')
          }
          return {
            ok: true,
            blockCount: result.newRegions.length,
            recoveryVersionId: result.recoveryVersionId,
            rationale,
          }
        }
        case 'insert_visual': {
          if (!canEdit) {
            throw new Error('Visual insertion is not available in this session.')
          }
          const anchorId = asString(args.anchorId, 'anchorId')
          const rationale = asString(args.rationale, 'rationale')
          const spec = args.spec as DocsmithVisualSpec
          const source = renderDocsmithVisual(spec)
          await moveAgentCursor(
            anchorId,
            'Choosing the visual insertion point',
            true,
            'navigating',
          )
          updateAgentCursor('Composing the visual system', 'editing')
          if (editorEngine === 'structured') {
            return applyStructuredCommands({
              explanation: rationale,
              commands: [
                {
                  type: 'insert_nodes',
                  anchorNodeId: anchorId,
                  position: 'after',
                  nodes: [
                    {
                      type: 'htmlBlock',
                      attrs: {
                        id: crypto.randomUUID(),
                        source,
                        mode: 'preview',
                      },
                    },
                  ],
                },
              ],
            })
          }
          await onBeforeDocumentMutation?.()
          const result = await insertChatBlocks(documentId, anchorId, [
            { tag: 'div', html: source },
          ])
          if (!result.ok) {
            updateAgentCursor('The visual could not be inserted', 'error')
            throw new Error(result.error)
          }
          updateAgentCursor('Refreshing the live visual', 'syncing')
          await onBlocksInserted?.({
            previousHtml: result.previousHtml,
            newHtml: result.newHtml,
            newRegions: result.newRegions,
          })
          const insertedKey = result.insertedKeys.at(-1) || anchorId
          await afterNextPaint()
          await moveAgentCursor(
            insertedKey,
            'Visual is live',
            false,
            'complete',
          )
          return { ok: true, insertedKey, rationale }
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
          const range =
            typeof args.from === 'number' &&
            Number.isInteger(args.from) &&
            typeof args.to === 'number' &&
            Number.isInteger(args.to)
              ? { from: args.from, to: args.to }
              : undefined
          await moveAgentCursor(
            regionKey,
            'Moving to the review target',
            true,
            'navigating',
            range,
          )
          updateAgentCursor('Writing a review note', 'editing')
          const result = await createComment(
            documentId,
            regionKey,
            comment,
            undefined,
            selectedText,
            undefined,
            editorEngine === 'structured' ? range : undefined,
          )
          if (!result.ok) {
            updateAgentCursor('The review note could not be added', 'error')
            throw new Error(result.error)
          }
          onCommentsAdded?.()
          updateAgentCursor('Review note is live', 'complete')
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
      onBeforeDocumentMutation,
      onBlocksInserted,
      onCommentsAdded,
      onDocumentReplaced,
      onDocumentRefresh,
      onRegionPatched,
      updateAgentCursor,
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
          updateAgentCursor(
            `${friendlyToolName(name)} needs attention`,
            'error',
          )
          toast.error(`Docsmith couldn't finish ${friendlyToolName(name)}.`)
          return
        }
        if (phase === 'completed' && name !== 'read_document') {
          toast.success(`${friendlyToolName(name)} complete.`)
        }
        if (
          phase === 'completed' &&
          (name === 'read_document' || name === 'get_editor_focus')
        ) {
          updateAgentCursor('Document context is ready', 'complete')
        }
        if (
          phase === 'started' &&
          (name === 'read_document' || name === 'get_editor_focus')
        ) {
          const fallbackKey =
            targetKeyForTool(argumentsValue) ||
            currentSelectionRef.current?.regionKey ||
            activeRegionRef.current ||
            null
          void moveAgentCursor(
            fallbackKey,
            friendlyToolName(name),
            false,
            'reading',
          )
        }
      },
      onError: (cause) => {
        setError(cause.message)
        setStatus('error')
      },
    })
    sessionRef.current = session
    const firstTarget =
      currentSelectionRef.current?.regionKey ||
      activeRegionRef.current ||
      null
    void moveAgentCursor(firstTarget, 'Joining you here', false)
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
    updateAgentCursor,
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
              {contextSources.length > 0 && (
                <p className="text-[10px] font-medium text-blue-700 dark:text-blue-300">
                  {contextSources.length} linked source
                  {contextSources.length === 1 ? '' : 's'} in context
                </p>
              )}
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

          {running && agentCursor && (
            <div
              className="mt-2 flex items-center gap-2 rounded-xl border border-blue-100 bg-white/80 px-3 py-2 text-[11px] text-slate-700 shadow-sm dark:border-blue-950 dark:bg-slate-900/80 dark:text-slate-200"
              aria-live="polite"
            >
              <span
                className={cn(
                  'size-2 shrink-0 rounded-full',
                  agentCursor.phase === 'complete'
                    ? 'bg-emerald-500'
                    : agentCursor.phase === 'error'
                      ? 'bg-red-500'
                      : 'animate-pulse bg-blue-500',
                )}
              />
              <span className="font-medium">
                Live in document: {agentCursor.activity}
              </span>
            </div>
          )}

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
  const isBusy = !['complete', 'error'].includes(cursor.phase)
  return (
    <>
      {cursor.selectionRects.map((rect, index) => (
        <span
          key={`${cursor.pulse}-${index}`}
          className="pointer-events-none absolute z-[28] rounded-[3px] bg-blue-400/30 ring-1 ring-blue-500/45 transition-all duration-500"
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
          }}
          data-docsmith-selection
          aria-hidden
        />
      ))}
      <div
        className={cn(
          'pointer-events-none absolute z-[29] rounded-lg border-2 transition-all duration-500',
          cursor.phase === 'complete'
            ? 'border-emerald-400/90 bg-emerald-400/10 shadow-[0_0_0_4px_rgba(52,211,153,0.12)]'
            : cursor.phase === 'error'
              ? 'border-red-400/90 bg-red-400/10 shadow-[0_0_0_4px_rgba(248,113,113,0.12)]'
              : 'border-blue-400/90 bg-blue-400/[0.06] shadow-[0_0_0_4px_rgba(96,165,250,0.12)]',
        )}
        style={{
          left: cursor.target.x - 5,
          top: cursor.target.y - 5,
          width: cursor.target.width + 10,
          height: cursor.target.height + 10,
        }}
        aria-hidden
      >
        {isBusy && (
          <span className="absolute inset-0 animate-pulse rounded-[inherit] bg-blue-400/[0.08]" />
        )}
      </div>
      <div
        className="pointer-events-none absolute left-0 top-0 z-30 will-change-transform"
        style={{
          transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
          transition: 'transform 520ms cubic-bezier(.22,1,.36,1)',
        }}
        data-docsmith-cursor
        data-phase={cursor.phase}
        aria-hidden
      >
        <span
          key={cursor.pulse}
          className={cn(
            'absolute -left-3 -top-3 size-9 rounded-full border-2',
            cursor.phase === 'complete'
              ? 'animate-ping border-emerald-500/60'
              : cursor.phase === 'error'
                ? 'border-red-500/60'
                : 'animate-ping border-blue-500/50',
          )}
        />
        <svg
          className={cn(
            isBusy &&
              'motion-safe:animate-[pulse_1.15s_ease-in-out_infinite]',
          )}
          width="34"
          height="46"
          viewBox="0 0 27 39"
          fill="none"
        >
          <path
            d="M2 2v23.8l6.7-6.1 4.7 10.7 5.1-2.4-4.5-10.1h9.2L2 2Z"
            fill={
              cursor.phase === 'complete'
                ? '#059669'
                : cursor.phase === 'error'
                  ? '#dc2626'
                  : '#2876d2'
            }
            stroke="white"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <div
          className={cn(
            'absolute top-7 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-[0_8px_24px_rgba(15,23,42,0.28)] ring-2 ring-white/90',
            cursor.phase === 'syncing' || cursor.phase === 'complete'
              ? 'right-3'
              : 'left-7',
            cursor.phase === 'complete'
              ? 'bg-emerald-600'
              : cursor.phase === 'error'
                ? 'bg-red-600'
                : 'bg-blue-600',
          )}
        >
          <DocsmithPaperclipMark className="h-5 w-4" />
          <span>Docsmith · {cursor.activity}</span>
          {isBusy && (
            <span className="ml-0.5 inline-flex gap-0.5" aria-hidden>
              <span className="size-1 animate-bounce rounded-full bg-white [animation-delay:-.2s]" />
              <span className="size-1 animate-bounce rounded-full bg-white [animation-delay:-.1s]" />
              <span className="size-1 animate-bounce rounded-full bg-white" />
            </span>
          )}
        </div>
      </div>
    </>
  )
}

function cursorPointForPhase(
  target: CursorPosition['target'],
  phase: CursorPhase,
) {
  const progress: Record<CursorPhase, number> = {
    navigating: 0.12,
    reading: 0.34,
    editing: 0.62,
    syncing: 0.82,
    complete: 0.92,
    error: 0.5,
  }
  const horizontalPadding = Math.min(24, target.width * 0.12)
  const usableWidth = Math.max(target.width - horizontalPadding * 2, 1)
  return {
    x: target.x + horizontalPadding + usableWidth * progress[phase],
    y:
      target.y +
      Math.max(
        4,
        Math.min(Math.max(target.height * 0.4, 18), target.height - 6),
      ),
  }
}

function afterNextPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

function visibleRangeRects(
  element: HTMLElement,
  from: number,
  to: number,
): DOMRect[] {
  if (to <= from) return []
  type Boundary = { node: Node; offset: number }
  type VisibleSegment =
    | { kind: 'text'; node: Text; start: number; end: number }
    | {
        kind: 'break'
        parent: Node
        index: number
        start: number
        end: number
      }
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (
          node instanceof Element &&
          node.matches('script, style, template')
        ) {
          return NodeFilter.FILTER_REJECT
        }
        return node instanceof Text || node instanceof HTMLBRElement
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP
      },
    },
  )
  const segments: VisibleSegment[] = []
  let textLength = 0
  while (walker.nextNode()) {
    const node = walker.currentNode
    if (node instanceof Text) {
      segments.push({
        kind: 'text',
        node,
        start: textLength,
        end: textLength + node.data.length,
      })
      textLength += node.data.length
    } else if (node instanceof HTMLBRElement && node.parentNode) {
      segments.push({
        kind: 'break',
        parent: node.parentNode,
        index: Array.prototype.indexOf.call(node.parentNode.childNodes, node),
        start: textLength,
        end: textLength + 1,
      })
      textLength += 1
    }
  }
  const start = Math.max(0, Math.min(textLength, from))
  const end = Math.max(start, Math.min(textLength, to))
  const boundaryAt = (offset: number): Boundary | null => {
    for (const segment of segments) {
      if (offset < segment.start || offset > segment.end) continue
      if (segment.kind === 'text') {
        return { node: segment.node, offset: offset - segment.start }
      }
      return {
        node: segment.parent,
        offset: segment.index + (offset === segment.end ? 1 : 0),
      }
    }
    return offset === 0 ? { node: element, offset: 0 } : null
  }
  const startBoundary = boundaryAt(start)
  const endBoundary = boundaryAt(end)
  if (!startBoundary || !endBoundary) return []
  try {
    const range = document.createRange()
    range.setStart(startBoundary.node, startBoundary.offset)
    range.setEnd(endBoundary.node, endBoundary.offset)
    return Array.from(range.getClientRects())
  } catch {
    return []
  }
}

function unionClientRects(rects: DOMRect[]): DOMRect | null {
  if (!rects.length) return null
  const left = Math.min(...rects.map((rect) => rect.left))
  const top = Math.min(...rects.map((rect) => rect.top))
  const right = Math.max(...rects.map((rect) => rect.right))
  const bottom = Math.max(...rects.map((rect) => rect.bottom))
  return new DOMRect(left, top, right - left, bottom - top)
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
    apply_region_commands: 'Precise formatting',
    replace_region_with_blocks: 'Editable draft',
    replace_document_with_blocks: 'Whole document transformation',
    insert_blocks: 'Content insertion',
    insert_visual: 'Polished visual',
    apply_structured_commands: 'Structured edit',
    add_comment: 'Review comment',
  }
  return labels[name] || name.replaceAll('_', ' ')
}

function targetKeyForTool(value: unknown) {
  const args = asRecord(value)
  for (const key of [
    'regionKey',
    'afterRegionKey',
    'nodeId',
    'anchorNodeId',
    'anchorId',
  ]) {
    if (typeof args[key] === 'string') return args[key] as string
  }
  const commands = args.commands
  if (Array.isArray(commands) && commands.length) {
    const first = asRecord(commands[0])
    if (typeof first.regionKey === 'string') return first.regionKey
    return firstStructuredTargetInCommands(commands as StructuredCommand[])
  }
  return null
}

function firstStructuredTargetInCommands(commands: StructuredCommand[]) {
  for (const command of commands) {
    const target = firstStructuredTarget(command)
    if (target) return target
  }
  return null
}

function firstStructuredCursorFocus(
  commands: StructuredCommand[],
): {
  nodeId: string
  range: { from: number; to: number } | null
} | null {
  for (const command of commands) {
    if (
      (command.type === 'set_marks' || command.type === 'replace_text') &&
      typeof command.from === 'number' &&
      typeof command.to === 'number'
    ) {
      return {
        nodeId: command.nodeId,
        range: { from: command.from, to: command.to },
      }
    }
  }
  const nodeId = firstStructuredTargetInCommands(commands)
  return nodeId ? { nodeId, range: null } : null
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

function parseBlocks(value: unknown, maxItems = 12) {
  if (!Array.isArray(value) || !value.length || value.length > maxItems) {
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

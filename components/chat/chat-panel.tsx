'use client'

/**
 * Docsmith chat panel — streaming AI conversation embedded next to
 * the editor. Renders accept/reject cards for `proposeEdits` tool
 * calls; nothing is applied to the document until the user accepts.
 *
 * Persistence: history seeds from `getChatMessages` on mount; each
 * turn writes back via the `/api/chat` route's `onFinish`. Reloads
 * replay the full conversation including tool cards (the cards are
 * reconstructed from `parts`).
 *
 * Edit application: when the user clicks Accept on a card, we call
 * `applyChatEdit` and ALSO ping `onEditApplied(regionKey, newHtml)`
 * so the document-viewer can patch its local state without a full
 * refetch — same instant-feedback shape as our other optimistic UI.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import {
  Sparkles,
  X,
  Send,
  Loader2,
  Trash2,
  Check,
  XCircle,
  FileText,
  Link as LinkIcon,
  BookOpen,
  Hash,
  Eye,
  MessageSquare,
  Paperclip,
  ChevronDown,
  Brain,
  MoreVertical,
  Mic,
  Database,
  ExternalLink,
  MousePointer2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  applyChatEdit,
  clearChatMessages,
  getChatMessages,
  getEditResolutions,
  insertChatBlocks,
  replaceChatDocumentWithBlocks,
  recordEditResolution,
  type ChatMessageRow,
} from '@/lib/actions/chat'
import { getDocumentForChat } from '@/lib/ai/document-context'
import { renderChatMarkdown } from '@/lib/chat-markdown'
import { type AttachedSource } from '@/components/chat/source-picker'
import { AttachmentMenu } from '@/components/chat/attachment-menu'
import { KnowledgeEditor } from '@/components/chat/knowledge-editor'
import { KnowledgeScopeSelector } from '@/components/chat/knowledge-scope-selector'
import { InlineChatVisual } from '@/components/chat/inline-chat-visual'
import { ChatDiagram } from '@/components/chat/chat-diagram'
import { DocsmithCharacter } from '@/components/docsmith/docsmith-character'
import {
  DEFAULT_DOCSMITH_MODEL,
  DOCSMITH_MODELS,
  docsmithProviderForModel,
} from '@/lib/ai/docsmith-models'
import type { DocsmithKnowledgeScope } from '@/lib/search/knowledge-scope'
import { createComment } from '@/lib/actions/comments'
import {
  prepareStructuredProposalAcceptance,
  rejectStructuredProposal,
  resolveStructuredProposal,
} from '@/lib/actions/structured-transactions'
import type {
  StructuredCommand,
  StructuredDocumentTheme,
  StructuredTargetCheck,
} from '@html-docs/editor/structured/types'
import type { RegionCommand } from '@html-docs/editor/regions/types'
import { applyDocsmithRegionCommands } from '@/lib/actions/region-commands'
import {
  docsmithVisualLabel,
  renderDocsmithVisual,
  type DocsmithVisualSpec,
} from '@/lib/docsmith-visuals'
import { usePromptHistory } from '@/hooks/use-prompt-history'
import type { DocsmithCursorController } from '@/hooks/use-docsmith-cursor'
import type { DocsmithCursorPhase } from '@/lib/docsmith-cursor'

type ProposeEditsInput = {
  edits: Array<{
    regionKey: string
    newHtml: string
    rationale?: string
  }>
}

type InsertBlocksInput = {
  afterRegionKey: string
  blocks: Array<{ tag: string; html: string }>
  rationale?: string
}

type DocumentReplacementInput = {
  title?: string
  blocks: Array<{ tag: string; html: string }>
  rationale: string
}

type VisualProposalInput = {
  anchorId: string
  spec: DocsmithVisualSpec
  rationale?: string
}

type ChatVisualInput = {
  spec: DocsmithVisualSpec
}

type AddCommentsInput = {
  comments: Array<{
    regionKey: string
    selectedText: string
    comment: string
    from?: number
    to?: number
  }>
}

type RegionProposalInput = {
  commands: RegionCommand[]
  explanation: string
}

type PointToRegionInput = {
  regionKey: string
  narration: string
  activity: string
  from?: number
  to?: number
  selectedText?: string
}

type StructuredProposalInput = {
  commands: StructuredCommand[]
  explanation: string
}

type ToolPart = {
  type: string
  toolCallId?: string
  state?: string
  input?: unknown
  output?: unknown
}

type AnyMessage = {
  id: string
  role: 'user' | 'assistant' | 'system'
  parts?: Array<{ type: string; text?: string } | ToolPart>
}

interface ChatPanelProps {
  documentId: string
  documentTitle: string
  workspaceId?: string | null
  editorEngine?: 'regions' | 'structured'
  /** The user's current text selection in the editor, fed up from
   *  ShadowDomViewer / IframeDocViewer. When non-null, the chat panel
   *  surfaces a dismissible chip and the model is told to default its
   *  edits / answers to this region. Null means no active selection. */
  currentSelection?: {
    regionKey: string
    text: string
    from?: number
    to?: number
  } | null
  onClose: () => void
  /** Flushes pending editor saves before a Docsmith write starts. */
  onBeforeDocumentMutation?: () => Promise<void>
  /** Patches the parent's local region map after an Accept. The parent may
   *  also reconcile a fresh server snapshot without remounting the page. */
  onEditApplied?: (
    regionKey: string,
    newHtml: string,
    previousHtml?: string,
  ) => void
  /** Applies inserted shell HTML and regions after an insertBlocks accept. */
  onBlocksInserted?: (result: {
    previousHtml: string
    previousRegions?: Array<{ region_key: string; content: string }>
    newHtml: string
    newRegions: Array<{ region_key: string; content: string }>
  }) => void
  /** Replaces the parent snapshot after an accepted whole-document transform. */
  onDocumentReplaced?: (result: {
    newHtml: string
    newRegions: Array<{ region_key: string; content: string }>
  }) => void | Promise<void>
  /** Reconciles structural region changes, such as converting a paragraph to a heading. */
  onDocumentRefresh?: () => void | Promise<void>
  /** Called after addComments tool creates review comments. The parent
   *  should refetch comments and open the comments panel. */
  onCommentsAdded?: () => void
  /** The region the user's cursor is currently in (even without a text
   *  selection). Passed to the API so Docsmith knows where the cursor
   *  sits and can default insertBlocks placement accordingly. */
  activeRegionKey?: string | null
  /** The shared Docsmith collaborator cursor, owned by the document viewer.
   *  Typed chat points it at the passage it is discussing or editing; voice
   *  mode drives the same cursor and outranks chat while it is working. */
  cursor: DocsmithCursorController
  /** Opens Docsmith's Realtime voice mode and begins a voice session. */
  onStartVoice: () => void
  voiceOpen?: boolean
  /** Keeps the latest explicitly attached context available when the host
   * switches from typed Docsmith chat into Realtime voice mode. */
  onContextSourcesChange?: (sources: AttachedSource[]) => void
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
}

export function ChatPanel({
  documentId,
  documentTitle,
  workspaceId,
  editorEngine = 'regions',
  currentSelection,
  cursor,
  onClose,
  onBeforeDocumentMutation,
  onEditApplied,
  onBlocksInserted,
  onDocumentReplaced,
  onDocumentRefresh,
  onCommentsAdded,
  activeRegionKey,
  onStartVoice,
  voiceOpen = false,
  onContextSourcesChange,
  onStructuredProposalAccept,
}: ChatPanelProps) {
  const [input, setInput] = useState('')
  const [knowledgeScope, setKnowledgeScope] = useState<DocsmithKnowledgeScope>(
    workspaceId ? 'workspace' : 'document',
  )
  const [historyLoaded, setHistoryLoaded] = useState(false)
  const [acceptedToolIds, setAcceptedToolIds] = useState<Set<string>>(
    () => new Set(),
  )
  const [rejectedToolIds, setRejectedToolIds] = useState<Set<string>>(
    () => new Set(),
  )

  // ── Model selector ──────────────────────────────────────────────────
  const [selectedModel, setSelectedModel] = useState<string>(DEFAULT_DOCSMITH_MODEL)
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false)
  // Track whether the header settings dropdown is open so we can close
  // it on unmount — Radix portals the content to document.body and
  // won't clean it up if the parent tree is torn down while open.
  const [settingsDropdownOpen, setSettingsDropdownOpen] = useState(false)
  const selectedModelInfo = DOCSMITH_MODELS.find((m) => m.id === selectedModel) ?? DOCSMITH_MODELS[0]
  const handleKnowledgeScopeChange = useCallback(
    (nextScope: DocsmithKnowledgeScope) => {
      if (
        nextScope === 'internet' &&
        docsmithProviderForModel(selectedModel) !== 'openai'
      ) {
        setSelectedModel('gpt-4.1-mini')
        toast.message('Internet search uses GPT-4.1 Mini.')
      }
      setKnowledgeScope(nextScope)
    },
    [selectedModel],
  )

  const handleModelChange = useCallback(
    (nextModel: string) => {
      setSelectedModel(nextModel)
      setModelDropdownOpen(false)
      if (
        knowledgeScope === 'internet' &&
        docsmithProviderForModel(nextModel) !== 'openai'
      ) {
        setKnowledgeScope('document')
        toast.message('Internet search was turned off for this model.')
      }
    },
    [knowledgeScope],
  )

  // Pinned selection — the last non-empty selection we saw from the
  // editor. We don't bind directly to `currentSelection` because the
  // browser collapses the editor's selection the moment the user
  // clicks into the chat textarea (or anywhere else outside the doc),
  // which would otherwise wipe the chip mid-conversation. The chip
  // stays put until either:
  //   • the user explicitly dismisses it (X button → selectionDismissed)
  //   • a NEW non-empty selection arrives (we replace the pin AND
  //     un-dismiss so the new selection is visible)
  const [pinnedSelection, setPinnedSelection] = useState<{
    regionKey: string
    text: string
    from?: number
    to?: number
  } | null>(null)
  const [selectionDismissed, setSelectionDismissed] = useState(false)
  useEffect(() => {
    if (currentSelection && currentSelection.text.trim()) {
      setPinnedSelection(currentSelection)
      setSelectionDismissed(false)
    }
    // currentSelection === null (selection collapsed) → keep the pin
    // so clicking into the textarea doesn't wipe the user's intent.
  }, [
    currentSelection?.regionKey,
    currentSelection?.text,
    currentSelection?.from,
    currentSelection?.to,
  ])
  const activeSelection =
    pinnedSelection && !selectionDismissed ? pinnedSelection : null

  // ── Source attachment state ──────────────────────────────────────
  const [attachedSources, setAttachedSources] = useState<AttachedSource[]>([])
  const [attachMenuOpenTo, setAttachMenuOpenTo] = useState<'document' | null>(null)
  const [showKnowledge, setShowKnowledge] = useState(false)
  // Track which sources were used for each assistant response.
  // Key: user message index (position in messages array), value: sources.
  // When a user message is sent with sources, the following assistant
  // message inherits them for display.
  const [sourcesUsed, setSourcesUsed] = useState<Map<number, AttachedSource[]>>(new Map())

  const handleSourceSelect = useCallback((source: AttachedSource) => {
    setAttachedSources((prev) => {
      // Prevent duplicates
      const isDupe = prev.some((s) => {
        if (s.type === 'document' && source.type === 'document')
          return s.documentId === source.documentId
        if (s.type === 'url' && source.type === 'url')
          return s.url === source.url
        if (s.type === 'section' && source.type === 'section')
          return s.heading === source.heading
        return false
      })
      const next = isDupe ? prev : [...prev, source]
      if (next.length) onContextSourcesChange?.(next)
      return next
    })
    // Remove the trailing `@` the user typed to trigger the picker
    setInput((prev) => prev.replace(/@$/, ''))
  }, [onContextSourcesChange])

  const handleRemoveSource = useCallback((index: number) => {
    setAttachedSources((prev) => {
      const next = prev.filter((_, i) => i !== index)
      onContextSourcesChange?.(next)
      return next
    })
  }, [onContextSourcesChange])

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const promptHistory = usePromptHistory({ scope: `doc:${documentId}`, textareaRef, setInput })

  const scrollRef = useRef<HTMLDivElement>(null)

  // Image & file attachment state for multimodal messages
  const [pendingImages, setPendingImages] = useState<{ file: File; preview: string }[]>([])
  const [pendingFiles, setPendingFiles] = useState<File[]>([])

  const addImageFiles = useCallback((files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (!imageFiles.length) return
    const newEntries = imageFiles.map(file => ({
      file,
      preview: URL.createObjectURL(file),
    }))
    setPendingImages(prev => [...prev, ...newEntries])
  }, [])

  const removeImage = useCallback((index: number) => {
    setPendingImages(prev => {
      const next = [...prev]
      URL.revokeObjectURL(next[index].preview)
      next.splice(index, 1)
      return next
    })
  }, [])

  // Cleanup preview URLs on unmount
  useEffect(() => {
    return () => {
      // Close Radix portals that would otherwise linger in document.body
      // after the panel is torn down (the "Docsmith UI remnant" bug).
      setSettingsDropdownOpen(false)
      setModelDropdownOpen(false)
      setShowKnowledge(false)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      pendingImages.forEach(img => URL.revokeObjectURL(img.preview))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The keyed-doc representation is large and computing it requires
  // DOM access (DOMParser walks the rendered HTML). Cache one promise
  // so back-to-back sends share the same computation. The doc itself
  // is mutating as the user edits, so we DON'T pre-cache forever —
  // we'll bust the cache on send so the model always sees the latest
  // shape (see handleSend below).
  const contextPromiseRef = useRef<{
    full: boolean
    promise: Promise<string>
  } | null>(null)
  useEffect(() => {
    contextPromiseRef.current = null
  }, [documentId])
  const getContext = useCallback(async (full = false) => {
    if (!contextPromiseRef.current || contextPromiseRef.current.full !== full) {
      contextPromiseRef.current = {
        full,
        promise: getDocumentForChat(
          documentId,
          documentTitle,
          editorEngine,
          full
            ? { maxChars: 900_000, maxBlockText: 20_000 }
            : undefined,
        ),
      }
    }
    return contextPromiseRef.current.promise
  }, [documentId, documentTitle, editorEngine])

  // The transport passes documentId/documentMarkdown on every send.
  // We can't pre-compute markdown here (need to await per-send so the
  // freshest doc state lands), so we override it inside `sendMessage`
  // via the `body` arg.
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat',
        body: { documentId },
      }),
    [documentId],
  )

  const {
    messages,
    sendMessage,
    setMessages,
    status,
    stop,
    error,
  } = useChat({ transport })

  /** False until the user sends something, so seeded history never points. */
  const liveSessionRef = useRef(false)

  // Seed history on mount — both the messages and the accept/reject
  // state of any suggested-edit cards. Without seeding the resolutions,
  // an already-applied edit rehydrates as a pending card with
  // Accept/Reject buttons, as if it had never been inserted.
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const [rows, resolutions] = await Promise.all([
          getChatMessages(documentId),
          getEditResolutions(documentId),
        ])
        if (cancelled) return
        const seeded = rowsToMessages(rows)
        if (seeded.length) setMessages(seeded as unknown as UIMessage[])
        if (resolutions.accepted.length) {
          setAcceptedToolIds(new Set(resolutions.accepted))
        }
        if (resolutions.rejected.length) {
          setRejectedToolIds(new Set(resolutions.rejected))
        }
      } catch (e) {
        console.error('[chat-panel] failed to seed chat history:', e)
      }
      setHistoryLoaded(true)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documentId])

  // Auto-scroll to bottom on new content. Only scroll the panel's own
  // container — never the page.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, status])

  const isStreaming = status === 'submitted' || status === 'streaming'

  const handleSend = useCallback(async () => {
    const trimmed = input.trim()
    if ((!trimmed && pendingImages.length === 0 && pendingFiles.length === 0) || isStreaming) return
    // Snapshot selection at send time so a stray selectionchange
    // between here and the network call doesn't drop it.
    const selectionForSend = activeSelection
    // A new question retires the previous answer's cursor, and marks this as a
    // live session so replies may point at the document.
    liveSessionRef.current = true
    cursor.clear('chat')
    // Snapshot and clear sources at send time
    const sourcesForSend = attachedSources.length > 0 ? [...attachedSources] : undefined
    if (sourcesForSend) onContextSourcesChange?.(sourcesForSend)
    promptHistory.record(trimmed)
    setInput('')
    setAttachedSources([])

    // Collect pending image + document files into a DataTransfer to build a FileList
    const allFiles = [
      ...pendingImages.map(img => img.file),
      ...pendingFiles,
    ]
    let fileList: FileList | undefined
    if (allFiles.length > 0) {
      const dt = new DataTransfer()
      allFiles.forEach(f => dt.items.add(f))
      fileList = dt.files
      pendingImages.forEach(img => URL.revokeObjectURL(img.preview))
      setPendingImages([])
      setPendingFiles([])
    }

    // Record sources so we can show "Sources used" on the assistant reply
    if (sourcesForSend) {
      // messages.length is the index where the new user message will land
      setSourcesUsed((prev) => {
        const next = new Map(prev)
        next.set(messages.length, sourcesForSend)
        return next
      })
    }
    try {
      // Bust the cache so the model sees the latest doc shape (the
      // user may have edited blocks since the last send).
      contextPromiseRef.current = null
      const requestsWholeDocument =
        /\b(?:entire|whole)\s+document\b|\b(?:replace|transform|rebuild|redesign)\s+(?:all of\s+)?(?:the|this)\s+document\b|\ball of (?:the|this) document\b/i.test(
          trimmed,
        )
      const documentContext = await getContext(requestsWholeDocument)
      sendMessage(
        { text: trimmed || 'See attached', ...(fileList ? { files: fileList } : {}) },
        {
          body: {
            documentId,
            documentContext,
            editorEngine,
            selection: selectionForSend,
            activeRegionKey: activeRegionKey ?? undefined,
            sources: sourcesForSend,
            model: selectedModel,
            knowledgeScope,
          },
        },
      )
      // Selection stays pinned across sends — the user clears it
      // explicitly via the chip's X, or replaces it by selecting
      // different text in the editor. Either action is intentional.
    } catch (e) {
      console.error('[chat-panel] send failed:', e)
      toast.error('Could not send message — please try again.')
    }
  }, [
    activeRegionKey,
    activeSelection,
    attachedSources,
    cursor,
    documentId,
    editorEngine,
    getContext,
    input,
    isStreaming,
    knowledgeScope,
    messages.length,
    onContextSourcesChange,
    pendingFiles,
    pendingImages,
    promptHistory,
    selectedModel,
    sendMessage,
  ])

  const handleClear = useCallback(async () => {
    const result = await clearChatMessages(documentId)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setMessages([])
    setAcceptedToolIds(new Set())
    setRejectedToolIds(new Set())
  }, [documentId, setMessages])

  // ── Shared Docsmith collaborator cursor ───────────────────────────────
  // Typed chat points the cursor at whatever it is discussing or about to
  // change. Voice mode drives the same cursor and outranks chat while a voice
  // tool is in flight, so every call here can legitimately be refused — treat
  // the return value as advisory and never block an edit on it.
  const pointCursor = useCallback(
    (
      targetKey: string | null,
      activity: string,
      phase: DocsmithCursorPhase = 'navigating',
      range?: { from?: number | null; to?: number | null } | null,
    ) => cursor.point('chat', { targetKey, activity, phase, range }),
    [cursor],
  )

  const updateCursor = useCallback(
    (activity: string, phase: DocsmithCursorPhase) => {
      cursor.update('chat', activity, phase)
    },
    [cursor],
  )

  /** Hovering or focusing a proposal row shows what that row would change. */
  const handlePreviewTarget = useCallback(
    (focus: CursorPreview) => {
      void pointCursor(focus.targetKey, focus.activity, 'reading', focus.range)
    },
    [pointCursor],
  )

  const handlePointBeforeComment = useCallback(
    (focus: CursorPreview) =>
      pointCursor(focus.targetKey, focus.activity, 'editing', focus.range),
    [pointCursor],
  )

  // Docsmith points at the subject of each new tool call as it arrives, so the
  // human sees the block while they read the message about it. Only for calls
  // produced in this session — replaying seeded history would scroll the
  // document on every page load.
  const pointedToolIdsRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!liveSessionRef.current) return
    const last = messages[messages.length - 1] as AnyMessage | undefined
    if (!last || last.role !== 'assistant') return
    const parts = last.parts || []
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const part = parts[i] as ToolPart
      if (!part?.type?.startsWith('tool-')) continue
      // Arguments stream in token by token; acting early would point at a
      // half-written region key.
      if (part.state === 'input-streaming') return
      const toolCallId = part.toolCallId ?? `${last.id}-${i}`
      if (pointedToolIdsRef.current.has(toolCallId)) return
      const focus = cursorFocusForToolPart(part)
      if (!focus) return
      pointedToolIdsRef.current.add(toolCallId)
      void pointCursor(
        focus.targetKey,
        focus.activity,
        'navigating',
        focus.range,
      )
      return
    }
  }, [messages, pointCursor])

  const handleAccept = useCallback(
    async (toolCallId: string, edits: ProposeEditsInput['edits']) => {
      await onBeforeDocumentMutation?.()
      let appliedAny = false
      let failed = false
      for (const edit of edits) {
        // Sequential whole-region edits: move to each block before writing it
        // so the human can follow which block is changing.
        await pointCursor(edit.regionKey, 'Applying the edit')
        updateCursor('Reading the current text', 'reading')
        const result = await applyChatEdit(
          documentId,
          edit.regionKey,
          edit.newHtml,
        )
        if (!result.ok) {
          failed = true
          updateCursor('That block changed first', 'error')
          toast.error(`Couldn't apply edit: ${result.error}`)
          continue
        }
        updateCursor('Applying the edit', 'editing')
        appliedAny = true
        onEditApplied?.(
          edit.regionKey,
          result.content,
          result.previousContent,
        )
      }
      if (appliedAny) {
        updateCursor('Syncing the document', 'syncing')
        setAcceptedToolIds((prev) => {
          const next = new Set(prev)
          next.add(toolCallId)
          return next
        })
        // Persist so the card stays "Applied" after a page reload.
        void recordEditResolution(documentId, toolCallId, 'accepted')
        if (!failed) updateCursor('Edit is live', 'complete')
        toast.success('Edit applied.')
      }
    },
    [
      documentId,
      onBeforeDocumentMutation,
      onEditApplied,
      pointCursor,
      updateCursor,
    ],
  )

  const handleAcceptInsert = useCallback(
    async (toolCallId: string, input: InsertBlocksInput) => {
      await onBeforeDocumentMutation?.()
      // Use the current cursor position (at click time) instead of the
      // AI's original anchor (at message-send time). Falls back to the
      // AI's anchor if no cursor is active.
      const anchorKey = activeRegionKey || input.afterRegionKey
      await pointCursor(anchorKey, 'Adding blocks here')
      updateCursor('Writing new blocks', 'editing')
      const result = await insertChatBlocks(
        documentId,
        anchorKey,
        input.blocks,
      )
      if (!result.ok) {
        updateCursor('The blocks could not be added', 'error')
        toast.error(`Couldn't insert: ${result.error}`)
        return
      }
      updateCursor('Syncing the document', 'syncing')
      setAcceptedToolIds((prev) => {
        const next = new Set(prev)
        next.add(toolCallId)
        return next
      })
      // Persist so the card stays "Applied" after a page reload.
      void recordEditResolution(documentId, toolCallId, 'accepted')
      toast.success(
        result.insertedKeys.length === 1
          ? 'Added to the doc.'
          : `Added ${result.insertedKeys.length} blocks to the doc.`,
      )
      // Pass optimistic data (new shell HTML + new regions) so the parent
      // can update immediately without a refetch round-trip.
      onBlocksInserted?.({
        previousHtml: result.previousHtml,
        newHtml: result.newHtml,
        newRegions: result.newRegions,
      })
      updateCursor('New content is live', 'complete')
    },
    [
      documentId,
      onBeforeDocumentMutation,
      onBlocksInserted,
      activeRegionKey,
      pointCursor,
      updateCursor,
    ],
  )

  const handleAcceptRegionCommands = useCallback(
    async (toolCallId: string, input: RegionProposalInput) => {
      await onBeforeDocumentMutation?.()
      // An atomic batch: highlight the first affected range, then apply the
      // whole set in one call rather than stepping the cursor per command.
      const focus = firstRegionCommandFocus(input.commands)
      if (focus) {
        await pointCursor(
          focus.regionKey,
          'Applying precise formatting',
          'navigating',
          focus.range,
        )
      }
      updateCursor('Applying precise formatting', 'editing')
      const result = await applyDocsmithRegionCommands(
        documentId,
        input.commands,
      )
      if (!result.ok) {
        updateCursor('The document changed first', 'error')
        toast.error(
          result.conflicts[0]?.message ||
            'The document changed, so the formatting was not applied.',
        )
        return
      }
      updateCursor('Syncing the document', 'syncing')
      for (const changed of result.changedRegions) {
        onEditApplied?.(changed.regionKey, changed.content)
      }
      if (
        input.commands.some(
          (command) =>
            command.type === 'set_block_type' ||
            command.type === 'set_block_style',
        )
      ) {
        await onDocumentRefresh?.()
      }
      setAcceptedToolIds((previous) => new Set(previous).add(toolCallId))
      void recordEditResolution(documentId, toolCallId, 'accepted')
      updateCursor('Formatting is live', 'complete')
      toast.success(
        input.commands.length === 1
          ? 'Formatting applied.'
          : `${input.commands.length} precise edits applied.`,
      )
    },
    [
      documentId,
      onBeforeDocumentMutation,
      onDocumentRefresh,
      onEditApplied,
      pointCursor,
      updateCursor,
    ],
  )

  const handleReject = useCallback(
    (toolCallId: string, structuredInput?: StructuredProposalInput) => {
      setRejectedToolIds((prev) => {
        const next = new Set(prev)
        next.add(toolCallId)
        return next
      })
      // Nothing is going to happen in the document, so stop pointing at it.
      cursor.clear('chat')
      // Persist so the card stays "Dismissed" after a page reload.
      if (editorEngine === 'structured') {
        void rejectStructuredProposal(documentId, toolCallId, structuredInput)
      } else {
        void recordEditResolution(documentId, toolCallId, 'rejected')
      }
    },
    [cursor, documentId, editorEngine],
  )

  const handleAcceptStructured = useCallback(
    async (
      toolCallId: string,
      input: StructuredProposalInput,
      acceptedCommandIndexes?: number[],
    ) => {
      if (!onStructuredProposalAccept) {
        toast.error('The structured editor is not ready.')
        return
      }
      const prepared = await prepareStructuredProposalAcceptance(
        documentId,
        toolCallId,
        input,
      )
      if (!prepared.ok) {
        toast.error(prepared.error)
        return
      }

      // Structured commands apply as one transaction, so point at the first
      // affected range and hold there for the whole batch.
      const focus = firstStructuredCursorFocus(prepared.proposal.commands)
      if (focus) {
        await pointCursor(
          focus.nodeId,
          'Applying structured changes',
          'navigating',
          focus.range,
        )
      }
      updateCursor('Applying structured changes', 'editing')
      const result = await onStructuredProposalAccept({
        commands: prepared.proposal.commands,
        targetChecks: prepared.proposal.targetChecks,
        acceptedCommandIndexes,
      })
      updateCursor('Syncing the document', 'syncing')
      const intendedCount =
        acceptedCommandIndexes?.length ?? prepared.proposal.commands.length
      const allApplied =
        intendedCount === prepared.proposal.commands.length &&
        result.appliedCommandIndexes.length === intendedCount
      const status = !result.applied
        ? 'conflicted'
        : allApplied
          ? 'accepted'
          : 'partially_accepted'
      await resolveStructuredProposal(documentId, prepared.proposal.id, {
        status,
        appliedCommandIndexes: result.appliedCommandIndexes,
        conflicts: result.conflicts,
        theme: result.theme,
      })

      if (result.applied) {
        setAcceptedToolIds((previous) => new Set(previous).add(toolCallId))
        updateCursor(
          allApplied ? 'Structured edit is live' : 'Applied the safe subset',
          'complete',
        )
        toast.success(
          allApplied
            ? 'AI proposal applied as one undoable change.'
            : 'Applied the safe subset; conflicting commands were skipped.',
        )
      } else {
        updateCursor('The document changed first', 'error')
        toast.error('The document changed, so this proposal was not applied.')
      }
    },
    [documentId, onStructuredProposalAccept, pointCursor, updateCursor],
  )

  const handleAcceptVisual = useCallback(
    async (toolCallId: string, input: VisualProposalInput) => {
      let source: string
      try {
        source = renderDocsmithVisual(input.spec)
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'The visual is invalid.',
        )
        return
      }

      if (editorEngine === 'structured') {
        await handleAcceptStructured(toolCallId, {
          explanation:
            input.rationale || `Insert ${docsmithVisualLabel(input.spec)}`,
          commands: [
            {
              type: 'insert_nodes',
              anchorNodeId: input.anchorId,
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
        return
      }

      const anchor = activeRegionKey || input.anchorId
      await onBeforeDocumentMutation?.()
      await pointCursor(anchor, 'Placing the visual')
      updateCursor('Composing the visual', 'editing')
      const result = await insertChatBlocks(documentId, anchor, [
        { tag: 'div', html: source },
      ])
      if (!result.ok) {
        updateCursor('The visual could not be inserted', 'error')
        toast.error(`Couldn't insert visual: ${result.error}`)
        return
      }
      updateCursor('Syncing the document', 'syncing')
      setAcceptedToolIds((previous) => new Set(previous).add(toolCallId))
      void recordEditResolution(documentId, toolCallId, 'accepted')
      onBlocksInserted?.({
        previousHtml: result.previousHtml,
        newHtml: result.newHtml,
        newRegions: result.newRegions,
      })
      updateCursor('The visual is live', 'complete')
      toast.success('Polished visual added to the document.')
    },
    [
      activeRegionKey,
      documentId,
      editorEngine,
      handleAcceptStructured,
      onBeforeDocumentMutation,
      onBlocksInserted,
      pointCursor,
      updateCursor,
    ],
  )

  const handleAcceptDocumentReplacement = useCallback(
    async (toolCallId: string, input: DocumentReplacementInput) => {
      await onBeforeDocumentMutation?.()
      // Whole-document rebuild: there is no single target, so anchor at the
      // top of the document and narrate from there.
      await pointCursor(null, 'Reading every block', 'reading')
      updateCursor('Rebuilding the document', 'editing')
      const result = await replaceChatDocumentWithBlocks(
        documentId,
        input.blocks,
        input.title,
      )
      if (!result.ok) {
        updateCursor('The rebuild was stopped', 'error')
        toast.error(`Couldn't replace document: ${result.error}`)
        return
      }
      updateCursor('Loading the rebuilt document', 'syncing')
      setAcceptedToolIds((previous) => new Set(previous).add(toolCallId))
      void recordEditResolution(documentId, toolCallId, 'accepted')
      await onDocumentReplaced?.({
        newHtml: result.newHtml,
        newRegions: result.newRegions,
      })
      // The old DOM is gone, so re-resolve rather than reusing stale geometry.
      await pointCursor(null, 'Rebuilt document is live', 'complete')
      toast.success('Document rebuilt. The previous version is recoverable.')
    },
    [
      documentId,
      onBeforeDocumentMutation,
      onDocumentReplaced,
      pointCursor,
      updateCursor,
    ],
  )

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-background">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border shrink-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <DocsmithCharacter
            status={voiceOpen ? 'listening' : 'idle'}
            audioLevel={0}
            className="h-14 w-14 -my-2 -ml-1 shrink-0"
            title="Clippy, your Docsmith voice collaborator"
          />
          <div>
            <h2 className="font-serif text-lg leading-tight">Docsmith</h2>
            <p className="text-xs text-muted-foreground leading-tight">
              Clippy · voice + writing partner
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onStartVoice}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold shadow-sm transition-colors',
              voiceOpen
                ? 'bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-300'
                : 'bg-blue-600 text-white hover:bg-blue-700',
            )}
            title="Brainstorm out loud with Clippy"
          >
            <Mic className="size-3.5" />
            {voiceOpen ? 'Voice open' : 'Brainstorm'}
          </button>
          <DropdownMenu open={settingsDropdownOpen} onOpenChange={setSettingsDropdownOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => setShowKnowledge((v) => !v)} className="gap-2">
                <BookOpen className="size-4" />
                Knowledge &amp; instructions
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem
                checked={cursor.cursorEnabled}
                onCheckedChange={cursor.setCursorEnabled}
                title="Show Docsmith's pointer and let it navigate to referenced passages"
              >
                Pointer &amp; movement
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={cursor.followEnabled}
                onCheckedChange={cursor.setFollowEnabled}
                disabled={!cursor.cursorEnabled}
                title="Keep Docsmith's pointer in view when it moves"
              >
                Keep pointer in view
              </DropdownMenuCheckboxItem>
              {messages.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleClear} className="gap-2">
                    <Trash2 className="size-4" />
                    Clear conversation
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={async () => {
                  if (!confirm('Delete this document? This cannot be undone.')) return
                  try {
                    const { deleteDocument } = await import('@/lib/actions/documents')
                    await deleteDocument(documentId)
                    toast.success('Document deleted')
                    window.location.href = '/documents'
                  } catch (e) {
                    console.error('[chat-panel] delete failed:', e)
                    toast.error('Could not delete document')
                  }
                }}
                className="gap-2 text-destructive focus:text-destructive"
              >
                <Trash2 className="size-4" />
                Delete document
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            onClick={onClose}
            className="size-8 rounded-lg hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      <KnowledgeScopeSelector
        value={knowledgeScope}
        hasWorkspace={Boolean(workspaceId)}
        onChange={handleKnowledgeScopeChange}
      />

      {/* Knowledge editor — slides in below the header */}
      {showKnowledge && (
        <KnowledgeEditor
          documentId={documentId}
          onClose={() => setShowKnowledge(false)}
        />
      )}

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-4 space-y-4">
          {!historyLoaded ? (
            <div className="text-center py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground mx-auto" />
            </div>
          ) : messages.length === 0 ? (
            <EmptyState onStartVoice={onStartVoice} />
          ) : (
            (messages as AnyMessage[]).map((m, idx) => {
              // If this is an assistant message, check if the preceding
              // user message had sources attached
              const msgSources = m.role === 'assistant' && idx > 0
                ? sourcesUsed.get(idx - 1)
                : undefined
              return (
                <MessageView
                  key={m.id}
                  message={m}
                  acceptedToolIds={acceptedToolIds}
                  rejectedToolIds={rejectedToolIds}
                  onAccept={handleAccept}
                  onAcceptInsert={handleAcceptInsert}
                  onAcceptRegionCommands={handleAcceptRegionCommands}
                  onAcceptStructured={handleAcceptStructured}
                  onAcceptVisual={handleAcceptVisual}
                  onAcceptDocumentReplacement={
                    handleAcceptDocumentReplacement
                  }
                  onReject={handleReject}
                  sourcesUsed={msgSources}
                  documentId={documentId}
                  onApplyComments={(toolCallId) => {
                    setAcceptedToolIds((s) => new Set(s).add(toolCallId))
                    onCommentsAdded?.()
                  }}
                  onPreview={handlePreviewTarget}
                  onPointBeforeComment={handlePointBeforeComment}
                />
              )
            })
          )}
          {isStreaming && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3 animate-spin" />
              <span>Docsmith is thinking…</span>
              <span className="font-mono text-[10px] text-muted-foreground/60">{selectedModelInfo.label}</span>
            </div>
          )}
          {error && (
            <div className="text-xs text-destructive">
              Something went wrong: {error.message}
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-border p-3 shrink-0 relative">
        {/* Model selector */}
        <div className="mb-2 relative">
          <button
            onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
            title={selectedModelInfo.description}
            className="flex items-center gap-1.5 rounded-md border border-border bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors w-full justify-between"
          >
            <span className="flex items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground/70">Model</span>
              <span className="font-medium text-foreground">{selectedModelInfo.label}</span>
              {(selectedModelInfo as { tag?: string }).tag && (
                <span className="rounded-full bg-muted px-1.5 py-0 text-[9px] text-muted-foreground">
                  {(selectedModelInfo as { tag?: string }).tag}
                </span>
              )}
            </span>
            <ChevronDown className="size-3" />
          </button>
          {modelDropdownOpen && (
            <>
              <div
                className="fixed inset-0 z-[9998]"
                onClick={() => setModelDropdownOpen(false)}
              />
              <div className="absolute bottom-full left-0 right-0 mb-1 z-[9999] rounded-lg border bg-card shadow-lg overflow-hidden" style={{ borderColor: 'var(--border)' }}>
                {DOCSMITH_MODELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => handleModelChange(m.id)}
                    className={cn(
                      'flex w-full items-start justify-between gap-3 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/60',
                      m.id === selectedModel && 'bg-accent/10',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span className="font-medium">{m.label}</span>
                        {m.tag && (
                          <span className="rounded-full bg-muted px-1.5 py-0 text-[9px] text-muted-foreground">
                            {m.tag}
                          </span>
                        )}
                      </span>
                      {m.description && (
                        <span className="mt-0.5 block text-[10px] leading-snug text-muted-foreground">
                          {m.description}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">{m.provider}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        {activeSelection && (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-border bg-muted/60 px-2 py-1.5 text-xs">
            <span className="text-muted-foreground shrink-0">↳ Re:</span>
            <span className="truncate italic text-foreground/80">
              &ldquo;{activeSelection.text.slice(0, 80)}{activeSelection.text.length > 80 ? '…' : ''}&rdquo;
            </span>
            <button
              onClick={() => setSelectionDismissed(true)}
              className="ml-auto shrink-0 text-muted-foreground hover:text-foreground"
              title="Don't include selection"
            >
              <X className="size-3" />
            </button>
          </div>
        )}
        {/* Context pills for attached sources */}
        {attachedSources.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachedSources.map((source, i) => {
              const preview = source.type === 'section'
                ? source.content.slice(0, 200) + (source.content.length > 200 ? '…' : '')
                : source.type === 'document'
                  ? source.preview
                  : undefined
              const pill = (
                <div
                  className="flex items-center gap-1.5 rounded-full border border-border bg-muted/60 pl-2 pr-1 py-0.5 text-xs"
                >
                  {source.type === 'document' ? (
                    <FileText className="size-3 text-accent shrink-0" />
                  ) : source.type === 'section' ? (
                    <Hash className="size-3 text-accent shrink-0" />
                  ) : (
                    <LinkIcon className="size-3 text-accent shrink-0" />
                  )}
                  <span className="truncate max-w-[40%] min-w-[60px] text-foreground/80">
                    {source.type === 'document'
                      ? source.title || 'Untitled'
                      : source.type === 'section'
                        ? source.heading
                        : source.title || truncateUrl(source.url)}
                  </span>
                  <button
                    onClick={() => handleRemoveSource(i)}
                    className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                    title="Remove source"
                  >
                    <X className="size-2.5" />
                  </button>
                </div>
              )
              if (!preview) return <span key={i}>{pill}</span>
              return (
                <Tooltip key={i}>
                  <TooltipTrigger asChild>
                    {pill}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-[280px] text-[11px] leading-relaxed">
                    {preview}
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        )}
        {/* Attachment previews (images + files) */}
        {(pendingImages.length > 0 || pendingFiles.length > 0) && (
          <div className="flex gap-2 flex-wrap mb-1">
            {pendingImages.map((img, i) => (
              <div key={`img-${i}`} className="relative group">
                <img
                  src={img.preview}
                  alt={img.file.name}
                  className="h-14 w-14 rounded-lg object-cover border border-border"
                />
                <button
                  onClick={() => removeImage(i)}
                  className="absolute -top-1.5 -right-1.5 rounded-full bg-foreground/80 text-background p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="size-2.5" />
                </button>
              </div>
            ))}
            {pendingFiles.map((file, i) => (
              <div
                key={`file-${i}`}
                className="relative group flex items-center gap-1.5 h-8 px-2 rounded-lg border border-border bg-muted/40 text-xs"
              >
                <Paperclip className="size-3 text-muted-foreground shrink-0" />
                <span className="max-w-[100px] truncate">{file.name}</span>
                <button
                  onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                  className="rounded-full bg-foreground/80 text-background p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ml-0.5"
                >
                  <X className="size-2" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              value={input}
              onPaste={(e) => {
                const items = e.clipboardData?.items
                if (!items) return
                const imageFiles: File[] = []
                for (let i = 0; i < items.length; i++) {
                  if (items[i].type.startsWith('image/')) {
                    const file = items[i].getAsFile()
                    if (file) imageFiles.push(file)
                  }
                }
                if (imageFiles.length > 0) {
                  e.preventDefault()
                  addImageFiles(imageFiles)
                }
              }}
              onChange={(e) => {
                const val = e.target.value
                promptHistory.noteInputChanged()
                setInput(val)
                // Detect @ at end of input (or after a space) to trigger picker
                if (val.endsWith('@') && (val.length === 1 || val.charAt(val.length - 2) === ' ')) {
                  setAttachMenuOpenTo('document')
                  setInput((prev) => prev.replace(/@$/, ''))
                }
              }}
              onKeyDown={(e) => {
                if (promptHistory.handleKeyDown(e)) return
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
              placeholder="Ask Docsmith anything… Type @ or + to attach"
              rows={2}
              className="w-full resize-none text-sm border border-border rounded-lg px-3 py-2 pr-9 focus:outline-none focus:ring-2 focus:ring-citron-signal/20 focus:border-accent"
            />
            {/* + attachment menu button inside textarea */}
            <div className="absolute right-2 bottom-2">
              <AttachmentMenu
                currentDocumentId={documentId}
                onImageFiles={(files) => addImageFiles(files)}
                onFiles={(files) => setPendingFiles(prev => [...prev, ...Array.from(files)])}
                onSourceSelect={handleSourceSelect}
                openTo={attachMenuOpenTo}
                onOpenChange={(open) => {
                  if (!open) setAttachMenuOpenTo(null)
                }}
              />
            </div>
          </div>
          {isStreaming ? (
            <button
              onClick={() => stop()}
              className="size-9 shrink-0 rounded-full border border-border bg-background flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
              title="Stop"
            >
              <XCircle className="size-4" />
            </button>
          ) : (
            <button
              onClick={handleSend}
              disabled={!input.trim() && pendingImages.length === 0 && pendingFiles.length === 0}
              className="size-9 shrink-0 rounded-full bg-accent text-accent-foreground flex items-center justify-center hover:bg-accent-deep transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
              title="Send"
            >
              <Send className="size-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 mt-1.5 px-1">
          <button
            onClick={async () => {
              if (isStreaming) return
              const reviewPrompt = 'Review this document and add comments on areas that could be improved — focus on clarity, structure, tone, and any gaps.'
              try {
                contextPromiseRef.current = null
                const documentContext = await getContext()
                sendMessage(
                  { text: reviewPrompt },
                  {
                    body: {
                      documentId,
                      documentContext,
                      editorEngine,
                      selection: activeSelection,
                      activeRegionKey: activeRegionKey ?? undefined,
                      model: selectedModel,
                      knowledgeScope,
                    },
                  },
                )
              } catch (e) {
                console.error('[chat-panel] review send failed:', e)
              }
            }}
            disabled={isStreaming}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors disabled:opacity-50"
            title="Ask Docsmith to review the document and add comments"
          >
            <Eye className="size-3" />
            Review doc
          </button>
          <p className="text-[10px] text-muted-foreground flex-1">
            Suggestions land as accept/reject cards — Docsmith never edits the doc directly.
          </p>
        </div>
      </div>
    </div>
  )
}

function EmptyState({ onStartVoice }: { onStartVoice: () => void }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-3 py-6 text-center">
      <div className="relative">
        <div className="absolute inset-x-6 bottom-5 h-10 rounded-full bg-blue-400/15 blur-2xl" />
        <DocsmithCharacter
          status="idle"
          audioLevel={0}
          className="relative h-40 w-40"
          title="Clippy is ready to brainstorm"
        />
      </div>
      <p className="-mt-2 font-serif text-xl font-semibold">
        Brainstorm out loud with Clippy
      </p>
      <p className="mt-1.5 max-w-[290px] text-xs leading-relaxed text-muted-foreground">
        Talk naturally while you work. I can listen, answer aloud, point to
        passages with my own cursor, and make the changes you ask for.
      </p>
      <button
        type="button"
        onClick={onStartVoice}
        className="mt-4 inline-flex h-11 items-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:-translate-y-0.5 hover:bg-blue-700"
      >
        <Mic className="size-4" />
        Start voice brainstorm
      </button>
      <p className="mt-3 text-[10px] text-muted-foreground">
        Or type below when you want a quiet conversation.
      </p>
    </div>
  )
}

function MessageView({
  message,
  acceptedToolIds,
  rejectedToolIds,
  onAccept,
  onAcceptInsert,
  onAcceptRegionCommands,
  onAcceptStructured,
  onAcceptVisual,
  onAcceptDocumentReplacement,
  onReject,
  sourcesUsed,
  documentId,
  onApplyComments,
  onPreview,
  onPointBeforeComment,
}: {
  message: AnyMessage
  acceptedToolIds: Set<string>
  rejectedToolIds: Set<string>
  onAccept: (toolCallId: string, edits: ProposeEditsInput['edits']) => void
  onAcceptInsert: (toolCallId: string, input: InsertBlocksInput) => void
  onAcceptRegionCommands: (
    toolCallId: string,
    input: RegionProposalInput,
  ) => void
  onAcceptStructured: (
    toolCallId: string,
    input: StructuredProposalInput,
    acceptedCommandIndexes?: number[],
  ) => void
  onAcceptVisual: (
    toolCallId: string,
    input: VisualProposalInput,
  ) => void
  onAcceptDocumentReplacement: (
    toolCallId: string,
    input: DocumentReplacementInput,
  ) => void
  onReject: (toolCallId: string, structuredInput?: StructuredProposalInput) => void
  sourcesUsed?: AttachedSource[]
  documentId: string
  onApplyComments?: (toolCallId: string) => void
  /** Previews a proposal row's target with the collaborator cursor. */
  onPreview?: (focus: CursorPreview) => void
  onPointBeforeComment?: (focus: CursorPreview) => Promise<unknown>
}) {
  const isUser = message.role === 'user'
  const parts = message.parts ?? []

  // Extract timestamp from message
  const timestamp = (message as { createdAt?: string | Date }).createdAt
  const timeStr = timestamp
    ? new Date(timestamp).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : null

  // Extract reasoning/thinking steps from parts
  const reasoningParts = parts.filter(
    (p) => p.type === 'reasoning' || p.type === 'thinking' || p.type === 'step-start',
  )

  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] space-y-2',
          isUser
            ? 'bg-accent text-accent-foreground rounded-2xl rounded-br-md px-3 py-2'
            : 'text-foreground',
        )}
      >
        {/* Thinking/reasoning log (assistant only) */}
        {!isUser && reasoningParts.length > 0 && (
          <div className="mb-1 rounded-md bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground space-y-0.5">
            {reasoningParts.map((p, i) => (
              <div key={i} className="flex items-center gap-1.5 italic">
                <Brain className="size-3 shrink-0 opacity-60" />
                <span>{(p as { text?: string }).text || (p as { type: string }).type?.replace(/-/g, ' ')}</span>
              </div>
            ))}
          </div>
        )}
        {parts.map((part, i) => {
          // Skip reasoning parts — already rendered above
          if (part.type === 'reasoning' || part.type === 'thinking' || part.type === 'step-start') {
            return null
          }
          // Render image/file attachments
          const filePart = part as { type: string; mediaType?: string; url?: string; filename?: string }
          if (filePart.type === 'file' && filePart.mediaType?.startsWith('image/') && filePart.url) {
            return (
              <img
                key={i}
                src={filePart.url}
                alt={filePart.filename || 'Attached image'}
                className="max-w-full max-h-48 rounded-lg object-contain"
              />
            )
          }
          if (part.type === 'text') {
            const text = (part as { text?: string }).text ?? ''
            // User bubbles stay plain — they typed it, no need to
            // re-format. Assistant messages get the markdown pass so
            // headings / lists / bold / code render properly.
            if (isUser) {
              return (
                <p key={i} className="text-sm whitespace-pre-wrap">
                  {text}
                </p>
              )
            }
            return (
              <div key={i} className="text-sm leading-relaxed space-y-1.5">
                {renderChatMarkdown(text)}
              </div>
            )
          }
          if (part.type === 'tool-proposeEdits') {
            const tp = part as ToolPart
            const input = tp.input as ProposeEditsInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.edits?.length) return null
            return (
              <ProposeEditsCard
                key={i}
                toolCallId={toolCallId}
                edits={input.edits}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() => onAccept(toolCallId, input.edits)}
                onReject={() => onReject(toolCallId)}
                onPreview={onPreview}
              />
            )
          }
          if (part.type === 'tool-insertBlocks') {
            const tp = part as ToolPart
            const input = tp.input as InsertBlocksInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.blocks?.length) return null
            return (
              <InsertBlocksCard
                key={i}
                input={input}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() => onAcceptInsert(toolCallId, input)}
                onReject={() => onReject(toolCallId)}
              />
            )
          }
          if (part.type === 'tool-proposeRegionCommands') {
            const tp = part as ToolPart
            const input = tp.input as RegionProposalInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.commands?.length) return null
            return (
              <RegionProposalCard
                key={i}
                input={input}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() => onAcceptRegionCommands(toolCallId, input)}
                onReject={() => onReject(toolCallId)}
                onPreview={onPreview}
              />
            )
          }
          if (part.type === 'tool-proposeStructuredCommands') {
            const tp = part as ToolPart
            const input = tp.input as StructuredProposalInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.commands?.length) return null
            return (
              <StructuredProposalCard
                key={i}
                input={input}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={(indexes) =>
                  onAcceptStructured(toolCallId, input, indexes)
                }
                onReject={() => onReject(toolCallId, input)}
                onPreview={onPreview}
              />
            )
          }
          if (part.type === 'tool-pointToRegion') {
            // Docsmith moving its own cursor is not a proposal — nothing is
            // applied and there is nothing to accept. The narration reads as
            // ordinary prose; the cursor move itself happens in ChatPanel.
            const input = (part as ToolPart).input as
              | PointToRegionInput
              | undefined
            if (!input?.narration) return null
            // A caption, not the answer. Rendering it as body prose made a
            // pointed-at explanation look complete when the real reply had
            // been truncated, so it is deliberately styled as an aside.
            return (
              <p
                key={i}
                className="flex items-center gap-1.5 text-[11px] text-muted-foreground"
              >
                <MousePointer2 className="size-3 shrink-0" />
                <span className="truncate">{input.narration}</span>
              </p>
            )
          }
          if (part.type === 'tool-showDiagram') {
            // The markup was sanitized server-side inside the tool's execute,
            // so this reads `output` and never the model's raw `input`.
            const output = (part as ToolPart).output as
              | { ok?: boolean; svg?: string; caption?: string; error?: string }
              | undefined
            if (!output) return null
            if (!output.ok || !output.svg) {
              return (
                <p key={i} className="text-xs italic text-muted-foreground">
                  {output.error || 'That diagram could not be rendered.'}
                </p>
              )
            }
            return (
              <ChatDiagram key={i} svg={output.svg} caption={output.caption} />
            )
          }
          if (part.type === 'tool-showVisual') {
            const input = (part as ToolPart).input as ChatVisualInput | undefined
            if (!input?.spec) return null
            return <InlineChatVisual key={i} spec={input.spec} />
          }
          if (part.type === 'tool-proposeVisual') {
            const tp = part as ToolPart
            const input = tp.input as VisualProposalInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.anchorId || !input.spec) return null
            return (
              <VisualProposalCard
                key={i}
                input={input}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() => onAcceptVisual(toolCallId, input)}
                onReject={() => onReject(toolCallId)}
              />
            )
          }
          if (part.type === 'tool-proposeDocumentReplacement') {
            const tp = part as ToolPart
            const input = tp.input as DocumentReplacementInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.blocks?.length) return null
            return (
              <DocumentReplacementCard
                key={i}
                input={input}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() =>
                  onAcceptDocumentReplacement(toolCallId, input)
                }
                onReject={() => onReject(toolCallId)}
              />
            )
          }
          if (part.type === 'tool-addComments') {
            const tp = part as ToolPart
            const input = tp.input as AddCommentsInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!input?.comments?.length) return null
            return (
              <AddCommentsCard
                key={i}
                toolCallId={toolCallId}
                input={input}
                documentId={documentId}
                applied={acceptedToolIds.has(toolCallId)}
                onApplied={() => onApplyComments?.(toolCallId)}
                onPreview={onPreview}
                onPointBeforeComment={onPointBeforeComment}
              />
            )
          }
          if (
            part.type === 'tool-searchLibrary' ||
            part.type === 'tool-searchWorkspace' ||
            part.type === 'tool-searchWiki'
          ) {
            const toolPart = part as ToolPart
            const output = toolPart.output as
              | {
                  results?: Array<{ title: string; url: string; snippet: string }>
                  note?: string
                }
              | undefined
            if (!output) return null
            return (
              <KnowledgeSearchCard
                key={i}
                label={
                  part.type === 'tool-searchLibrary'
                    ? 'Your documents'
                    : part.type === 'tool-searchWorkspace'
                      ? 'Workspace evidence'
                      : 'Site evidence'
                }
                results={output.results ?? []}
                note={output.note}
              />
            )
          }
          if (part.type === 'source-url') {
            const source = part as unknown as {
              url?: string
              title?: string
            }
            if (!source.url) return null
            return (
              <a
                key={i}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted/35 px-2 py-1 text-[11px] text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal/30"
              >
                <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{source.title || source.url}</span>
              </a>
            )
          }
          return null
        })}
        {/* Sources used footer */}
        {!isUser && sourcesUsed && sourcesUsed.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 mt-1 border-t border-border/50">
            <span className="text-[10px] text-muted-foreground">Sources:</span>
            {sourcesUsed.map((src, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-muted/60 border border-border/50 px-2 py-0.5 text-[10px] text-muted-foreground"
              >
                {src.type === 'document' ? (
                  <FileText className="size-2.5" />
                ) : src.type === 'section' ? (
                  <Hash className="size-2.5" />
                ) : (
                  <LinkIcon className="size-2.5" />
                )}
                {src.type === 'document'
                  ? src.title
                  : src.type === 'section'
                    ? src.heading
                    : src.title || (src as { url: string }).url}
              </span>
            ))}
          </div>
        )}
        {/* Timestamp */}
        {timeStr && (
          <div className={cn(
            'text-[10px] mt-1',
            isUser ? 'text-white/60 text-right' : 'text-muted-foreground',
          )}>
            {timeStr}
          </div>
        )}
      </div>
    </div>
  )
}

function KnowledgeSearchCard({
  label,
  results,
  note,
}: {
  label: string
  results: Array<{ title: string; url: string; snippet: string }>
  note?: string
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-muted/25 text-xs">
      <div className="flex items-center gap-1.5 border-b border-border px-3 py-2 font-semibold">
        <Database className="size-3" /> {label}
      </div>
      {results.length > 0 ? (
        <div className="divide-y divide-border">
          {results.map((source, index) => (
            <a
              key={`${source.url}-${index}`}
              href={source.url}
              className="group grid grid-cols-[20px_1fr_auto] gap-2 px-3 py-2.5 hover:bg-muted/60"
            >
              <span className="flex size-5 items-center justify-center rounded bg-citron-wash text-xs font-bold">
                {index + 1}
              </span>
              <span className="min-w-0">
                <strong className="block truncate">{source.title}</strong>
                <span className="mt-0.5 line-clamp-2 block leading-4 text-muted-foreground">
                  {source.snippet}
                </span>
              </span>
              <ExternalLink className="mt-0.5 size-3 text-muted-foreground group-hover:text-foreground" />
            </a>
          ))}
        </div>
      ) : (
        <p className="px-3 py-2.5 text-muted-foreground">{note || 'No matching passages found.'}</p>
      )}
    </div>
  )
}

/** What a hovered/focused proposal row asks the cursor to show. */
type CursorPreview = {
  targetKey: string
  activity: string
  range: { from: number; to: number } | null
}

/**
 * Hover and keyboard-focus handlers that preview a proposal row's target with
 * the collaborator cursor.
 *
 * Rows are made focusable so keyboard users get the same affordance as pointer
 * users. Previewing activates nothing, so the row carries a description rather
 * than a button role.
 */
function previewRowProps(
  onPreview: ((focus: CursorPreview) => void) | undefined,
  focus: CursorPreview | null,
  label: string,
) {
  if (!onPreview || !focus) return {}
  const show = () => onPreview(focus)
  return {
    onMouseEnter: show,
    onFocus: show,
    tabIndex: 0,
    'aria-label': label,
  }
}

const PREVIEW_ROW_CLASS =
  'rounded outline-none focus-visible:ring-2 focus-visible:ring-accent/50'

function ProposeEditsCard({
  edits,
  accepted,
  rejected,
  onAccept,
  onReject,
  onPreview,
}: {
  toolCallId: string
  edits: ProposeEditsInput['edits']
  accepted: boolean
  rejected: boolean
  onAccept: () => void
  onReject: () => void
  onPreview?: (focus: CursorPreview) => void
}) {
  const settled = accepted || rejected
  return (
    <div
      className={cn(
        'rounded-lg border p-3 space-y-2 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-accent/30 bg-accent-soft/40',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-accent-deep">
        <Sparkles className="size-3" />
        {edits.length === 1 ? 'Suggested edit' : `${edits.length} suggested edits`}
      </div>
      <div className="space-y-2">
        {edits.map((edit, i) => (
          <div
            key={i}
            className={cn('space-y-1', PREVIEW_ROW_CLASS)}
            {...previewRowProps(
              onPreview,
              {
                targetKey: edit.regionKey,
                activity: 'Reviewing this edit',
                range: null,
              },
              `Show the block this edit targets in the document`,
            )}
          >
            {edit.rationale && (
              <p className="text-xs text-muted-foreground italic">
                {edit.rationale}
              </p>
            )}
            <div className="text-xs bg-background/60 border border-border rounded p-2 max-h-40 overflow-y-auto">
              <code className="text-[11px] whitespace-pre-wrap break-words font-mono">
                {edit.newHtml}
              </code>
            </div>
            <p className="text-[10px] text-muted-foreground">
              region:{' '}
              <span className="font-mono">{edit.regionKey}</span>
            </p>
          </div>
        ))}
      </div>
      {!settled ? (
        <div className="flex items-center gap-2 pt-1">
          <Button
            size="sm"
            onClick={onAccept}
            className="h-7 px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
          >
            <Check className="size-3" />
            Accept
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            className="h-7 px-3 gap-1"
          >
            <XCircle className="size-3" />
            Reject
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Applied' : 'Dismissed'}
        </p>
      )}
    </div>
  )
}

function InsertBlocksCard({
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
}: {
  input: InsertBlocksInput
  accepted: boolean
  rejected: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const settled = accepted || rejected
  return (
    <div
      className={cn(
        'rounded-lg border p-3 space-y-2 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-accent/30 bg-accent-soft/40',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-accent-deep">
        <Sparkles className="size-3" />
        {input.blocks.length === 1 ? 'Add to document' : `Add ${input.blocks.length} blocks`}
      </div>
      {input.rationale && (
        <p className="text-xs text-muted-foreground italic">{input.rationale}</p>
      )}
      <div className="space-y-2">
        {input.blocks.map((block, i) => (
          <div key={i} className="text-xs bg-background/60 border border-border rounded p-2 max-h-40 overflow-y-auto">
            <div className="text-[10px] uppercase tracking-wide text-muted-foreground font-mono mb-1">
              {block.tag}
            </div>
            <code className="text-[11px] whitespace-pre-wrap break-words font-mono">
              {block.html || '(empty)'}
            </code>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground">
        Inserts after region <span className="font-mono">{input.afterRegionKey}</span>
      </p>
      {!settled ? (
        <div className="flex items-center gap-2 pt-1">
          <Button
            size="sm"
            onClick={onAccept}
            className="h-7 px-3 bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
          >
            <Check className="size-3" />
            Add to doc
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            className="h-7 px-3 gap-1"
          >
            <XCircle className="size-3" />
            Reject
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Added' : 'Dismissed'}
        </p>
      )}
    </div>
  )
}

function VisualProposalCard({
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
}: {
  input: VisualProposalInput
  accepted: boolean
  rejected: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const settled = accepted || rejected
  return (
    <div
      className={cn(
        'space-y-2 rounded-lg border p-3 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-sky-300 bg-sky-50/70 dark:bg-sky-950/20',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-sky-800 dark:text-sky-200">
        <Sparkles className="size-3" />
        Polished visual
      </div>
      <div className="rounded-md border border-sky-200/80 bg-background/80 p-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-[.12em] text-muted-foreground">
          {input.spec.kind}
        </div>
        <div className="mt-1 text-sm font-semibold">{input.spec.title}</div>
        {input.spec.summary && (
          <p className="mt-1 line-clamp-3 text-xs text-muted-foreground">
            {input.spec.summary}
          </p>
        )}
        <div className="mt-2 text-[10px] text-muted-foreground">
          Deterministic layout · {input.spec.tone || 'ocean'} palette
        </div>
      </div>
      {!settled ? (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={onAccept}
            className="h-7 gap-1 bg-sky-700 px-3 text-white hover:bg-sky-800"
          >
            <Check className="size-3" />
            Add visual
          </Button>
          <Button size="sm" variant="outline" onClick={onReject} className="h-7">
            <XCircle className="size-3" />
            Reject
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Added as one undoable block' : 'Dismissed'}
        </p>
      )}
    </div>
  )
}

function DocumentReplacementCard({
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
}: {
  input: DocumentReplacementInput
  accepted: boolean
  rejected: boolean
  onAccept: () => void
  onReject: () => void
}) {
  const settled = accepted || rejected
  const titleCount = input.blocks.filter((block) => block.tag === 'h1').length
  return (
    <div
      className={cn(
        'space-y-2 rounded-lg border p-3 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-amber-300 bg-amber-50 dark:bg-amber-950/20',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-100">
        <FileText className="size-3.5" />
        Replace the entire document
      </div>
      <p className="text-xs text-muted-foreground">{input.rationale}</p>
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded border bg-background/70 p-2">
          <div className="font-semibold">{input.blocks.length}</div>
          <div className="text-muted-foreground">editable blocks</div>
        </div>
        <div className="rounded border bg-background/70 p-2">
          <div className="font-semibold">{titleCount || 'No'} title block</div>
          <div className="text-muted-foreground">in replacement</div>
        </div>
      </div>
      <p className="text-[11px] leading-relaxed text-amber-900/80 dark:text-amber-100/80">
        A named recovery version is saved first. Acceptance is revision-checked
        and can be restored from version history.
      </p>
      {!settled ? (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={onAccept}
            className="h-7 gap-1 bg-amber-700 px-3 text-white hover:bg-amber-800"
          >
            <Check className="size-3" />
            Replace all
          </Button>
          <Button size="sm" variant="outline" onClick={onReject} className="h-7">
            <XCircle className="size-3" />
            Keep current
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Replaced with recovery saved' : 'Current document kept'}
        </p>
      )}
    </div>
  )
}

function StructuredProposalCard({
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
  onPreview,
}: {
  input: StructuredProposalInput
  accepted: boolean
  rejected: boolean
  onAccept: (acceptedCommandIndexes: number[]) => void
  onReject: () => void
  onPreview?: (focus: CursorPreview) => void
}) {
  const settled = accepted || rejected
  const [selectedIndexes, setSelectedIndexes] = useState<Set<number>>(
    () => new Set(input.commands.map((_, index) => index)),
  )
  return (
    <div
      className={cn(
        'rounded-lg border p-3 space-y-2 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-accent/30 bg-accent-soft/40',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-accent-deep">
        <Sparkles className="size-3" />
        {input.commands.length === 1
          ? 'Structured edit'
          : `${input.commands.length} structured edits`}
      </div>
      <p className="text-xs text-muted-foreground">{input.explanation}</p>
      <div className="max-h-44 space-y-1.5 overflow-y-auto">
        {input.commands.map((command, index) => (
          <label
            key={index}
            className="flex cursor-pointer items-start gap-2 rounded border border-border bg-background/70 px-2 py-1.5 focus-within:ring-2 focus-within:ring-accent/50"
            onMouseEnter={() => {
              const focus = firstStructuredCursorFocus([command])
              if (focus) {
                onPreview?.({
                  targetKey: focus.nodeId,
                  activity: 'Reviewing this change',
                  range: focus.range,
                })
              }
            }}
            onFocus={() => {
              const focus = firstStructuredCursorFocus([command])
              if (focus) {
                onPreview?.({
                  targetKey: focus.nodeId,
                  activity: 'Reviewing this change',
                  range: focus.range,
                })
              }
            }}
          >
            {!settled && (
              <input
                type="checkbox"
                className="mt-0.5 size-3.5 accent-emerald-600"
                checked={selectedIndexes.has(index)}
                onChange={(event) => {
                  setSelectedIndexes((previous) => {
                    const next = new Set(previous)
                    if (event.target.checked) next.add(index)
                    else next.delete(index)
                    return next
                  })
                }}
                aria-label={`Include ${command.type} command`}
              />
            )}
            <div className="min-w-0">
              <div className="font-mono text-[10px] font-medium">
                {command.type}
              </div>
              {'nodeId' in command && (
                <div className="truncate font-mono text-[10px] text-muted-foreground">
                  node:{String(command.nodeId)}
                </div>
              )}
              {'anchorNodeId' in command && (
                <div className="truncate font-mono text-[10px] text-muted-foreground">
                  anchor:{String(command.anchorNodeId)}
                </div>
              )}
            </div>
          </label>
        ))}
      </div>
      {!settled ? (
        <div className="flex items-center gap-2 pt-1">
          <Button
            size="sm"
            disabled={selectedIndexes.size === 0}
            onClick={() =>
              onAccept([...selectedIndexes].sort((a, b) => a - b))
            }
            className="h-7 gap-1 bg-emerald-600 px-3 text-white hover:bg-emerald-700"
          >
            <Check className="size-3" />
            {selectedIndexes.size === input.commands.length
              ? 'Accept'
              : `Accept ${selectedIndexes.size} selected`}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            className="h-7 gap-1 px-3"
          >
            <XCircle className="size-3" />
            Reject
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Applied as one undoable change' : 'Dismissed'}
        </p>
      )}
    </div>
  )
}

function RegionProposalCard({
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
  onPreview,
}: {
  input: RegionProposalInput
  accepted: boolean
  rejected: boolean
  onAccept: () => void
  onReject: () => void
  onPreview?: (focus: CursorPreview) => void
}) {
  const settled = accepted || rejected
  return (
    <div
      className={cn(
        'space-y-2 rounded-lg border p-3 shadow-sm',
        accepted
          ? 'border-emerald-300 bg-emerald-50 dark:bg-emerald-950/20'
          : rejected
            ? 'border-border bg-muted/40 opacity-70'
            : 'border-accent/30 bg-accent-soft/40',
      )}
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-accent-deep">
        <Sparkles className="size-3" />
        {input.commands.length === 1
          ? 'Precise document edit'
          : `${input.commands.length} precise document edits`}
      </div>
      <p className="text-xs text-muted-foreground">{input.explanation}</p>
      <div className="max-h-44 space-y-1.5 overflow-y-auto">
        {input.commands.map((command, index) => (
          <div
            key={index}
            className={cn(
              'border border-border bg-background/70 px-2 py-1.5',
              PREVIEW_ROW_CLASS,
            )}
            {...previewRowProps(
              onPreview,
              firstRegionCommandFocus([command])
                ? {
                    targetKey: command.regionKey,
                    activity: 'Reviewing this change',
                    range: firstRegionCommandFocus([command])!.range,
                  }
                : null,
              `Show the passage this ${command.type} change targets`,
            )}
          >
            <div className="font-mono text-[10px] font-medium">
              {command.type}
            </div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              region:{command.regionKey}
              {'from' in command && 'to' in command
                ? ` · ${command.from}:${command.to}`
                : ''}
            </div>
            {'expectedText' in command && command.expectedText && (
              <div className="mt-1 truncate text-[10px] text-muted-foreground">
                “{command.expectedText}”
              </div>
            )}
          </div>
        ))}
      </div>
      {!settled ? (
        <div className="flex items-center gap-2 pt-1">
          <Button
            size="sm"
            onClick={onAccept}
            className="h-7 gap-1 bg-emerald-600 px-3 text-white hover:bg-emerald-700"
          >
            <Check className="size-3" />
            Accept
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onReject}
            className="h-7 gap-1 px-3"
          >
            <XCircle className="size-3" />
            Reject
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-muted-foreground">
          {accepted ? 'Applied with a recovery version' : 'Dismissed'}
        </p>
      )}
    </div>
  )
}

function AddCommentsCard({
  toolCallId,
  input,
  documentId,
  applied,
  onApplied,
  onPreview,
  onPointBeforeComment,
}: {
  toolCallId: string
  input: AddCommentsInput
  documentId: string
  applied: boolean
  onApplied: () => void
  onPreview?: (focus: CursorPreview) => void
  onPointBeforeComment?: (focus: CursorPreview) => Promise<unknown>
}) {
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addedCount, setAddedCount] = useState(0)

  const handleApply = useCallback(async () => {
    setApplying(true)
    setError(null)
    let successCount = 0
    for (const c of input.comments) {
      try {
        // Comments are written one at a time, so walk the cursor to each
        // passage before its comment lands.
        await onPointBeforeComment?.({
          targetKey: c.regionKey,
          activity: 'Leaving a comment',
          range:
            typeof c.from === 'number' && typeof c.to === 'number'
              ? { from: c.from, to: c.to }
              : null,
        })
        const result = await createComment(
          documentId,
          c.regionKey,
          c.comment,
          undefined, // no parentId
          c.selectedText,
          undefined,
          typeof c.from === 'number' && typeof c.to === 'number'
            ? { from: c.from, to: c.to }
            : undefined,
        )
        if (result.ok) {
          successCount++
        } else {
          console.error('[addComments] failed to create comment:', result.error)
        }
      } catch (e) {
        console.error('[addComments] failed to create comment:', e)
      }
    }
    setAddedCount(successCount)
    if (successCount === 0) {
      setError('Failed to add comments')
      setApplying(false)
      return
    }
    setApplying(false)
    onApplied()
  }, [input, documentId, onApplied, onPointBeforeComment])

  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex items-center gap-2">
        <MessageSquare className="size-4 text-accent" />
        <span className="text-xs font-medium">
          {applied
            ? `Added ${addedCount} review comment${addedCount === 1 ? '' : 's'}`
            : `${input.comments.length} review comment${input.comments.length === 1 ? '' : 's'}`}
        </span>
      </div>

      {/* Preview of comments */}
      <div className="space-y-1.5 max-h-40 overflow-y-auto">
        {input.comments.map((c, i) => (
          <div
            key={i}
            className={cn(
              'text-[11px] bg-muted/50 px-2 py-1.5 space-y-0.5',
              PREVIEW_ROW_CLASS,
            )}
            {...previewRowProps(
              onPreview,
              {
                targetKey: c.regionKey,
                activity: 'Reviewing this passage',
                range:
                  typeof c.from === 'number' && typeof c.to === 'number'
                    ? { from: c.from, to: c.to }
                    : null,
              },
              'Show the passage this comment refers to',
            )}
          >
            {c.selectedText && (
              <p className="text-muted-foreground italic truncate">
                &ldquo;{c.selectedText.length > 60 ? c.selectedText.slice(0, 57) + '…' : c.selectedText}&rdquo;
              </p>
            )}
            <p className="text-foreground">{c.comment}</p>
          </div>
        ))}
      </div>

      {error && (
        <p className="text-[11px] text-destructive">{error}</p>
      )}

      {!applied ? (
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={handleApply}
            disabled={applying}
            className="h-7 px-3 gap-1 bg-accent text-accent-foreground hover:bg-accent-deep"
          >
            {applying ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Check className="size-3" />
            )}
            {applying ? 'Adding…' : 'Add comments'}
          </Button>
        </div>
      ) : (
        <p className="text-[11px] font-medium text-emerald-600">
          Comments added — open the Comments panel to see them.
        </p>
      )}
    </div>
  )
}

/**
 * Truncate a URL for display in a context pill. Shows hostname +
 * first path segment, capped at 40 chars total.
 */
function truncateUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname
    const display = u.hostname + path
    return display.length > 40 ? display.slice(0, 37) + '…' : display
  } catch {
    return url.length > 40 ? url.slice(0, 37) + '…' : url
  }
}

/**
 * Reconstruct UIMessage objects the AI SDK can hydrate from our row
 * format. We persist `parts` as JSONB exactly as the SDK serialised
 * them, so this is mostly just shaping. Rows missing `parts` (older
 * inserts, plain-text seeds) get a single text part.
 */
function rowsToMessages(rows: ChatMessageRow[]): AnyMessage[] {
  return rows.map((r) => {
    const parts = Array.isArray(r.parts)
      ? (r.parts as AnyMessage['parts'])
      : [{ type: 'text', text: r.content }]
    return {
      id: r.id,
      role: r.role,
      parts,
    }
  })
}

/**
 * The range a region-command batch is centred on, so the cursor can highlight
 * the exact characters about to change rather than the whole block.
 */
function firstRegionCommandFocus(commands: RegionCommand[]): {
  regionKey: string
  range: { from: number; to: number } | null
} | null {
  for (const command of commands) {
    if (
      'from' in command &&
      'to' in command &&
      typeof command.from === 'number' &&
      typeof command.to === 'number'
    ) {
      return {
        regionKey: command.regionKey,
        range: { from: command.from, to: command.to },
      }
    }
  }
  const first = commands[0]
  return first ? { regionKey: first.regionKey, range: null } : null
}

/** Structured equivalent of {@link firstRegionCommandFocus}. */
function firstStructuredCursorFocus(commands: StructuredCommand[]): {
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
  for (const command of commands) {
    const nodeId = firstStructuredTarget(command)
    if (nodeId) return { nodeId, range: null }
  }
  return null
}

function firstStructuredTarget(command: StructuredCommand): string | null {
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
    default:
      return null
  }
}

/**
 * What the cursor should point at when a tool call first streams in, so the
 * human sees the subject of the message while they read it.
 *
 * Returns null for tools with no single target (whole-document rebuilds,
 * chat-only visuals, retrieval), which are left to the accept handlers.
 */
function cursorFocusForToolPart(part: ToolPart): {
  targetKey: string
  activity: string
  range: { from: number; to: number } | null
} | null {
  const input = part.input as Record<string, unknown> | undefined
  if (!input) return null

  switch (part.type) {
    case 'tool-pointToRegion': {
      const pointer = input as PointToRegionInput
      if (typeof pointer.regionKey !== 'string') return null
      const range =
        typeof pointer.from === 'number' && typeof pointer.to === 'number'
          ? { from: pointer.from, to: pointer.to }
          : null
      return {
        targetKey: pointer.regionKey,
        activity: pointer.activity || 'Looking at this block',
        range,
      }
    }
    case 'tool-proposeEdits': {
      const first = (input as ProposeEditsInput).edits?.[0]
      return first?.regionKey
        ? {
            targetKey: first.regionKey,
            activity: 'Suggesting an edit',
            range: null,
          }
        : null
    }
    case 'tool-insertBlocks': {
      const anchor = (input as InsertBlocksInput).afterRegionKey
      return typeof anchor === 'string'
        ? { targetKey: anchor, activity: 'Suggesting new blocks', range: null }
        : null
    }
    case 'tool-proposeVisual': {
      const anchor = (input as VisualProposalInput).anchorId
      return typeof anchor === 'string'
        ? { targetKey: anchor, activity: 'Suggesting a visual', range: null }
        : null
    }
    case 'tool-addComments': {
      const first = (input as AddCommentsInput).comments?.[0]
      if (!first?.regionKey) return null
      return {
        targetKey: first.regionKey,
        activity: 'Reviewing this passage',
        range:
          typeof first.from === 'number' && typeof first.to === 'number'
            ? { from: first.from, to: first.to }
            : null,
      }
    }
    case 'tool-proposeRegionCommands': {
      const focus = firstRegionCommandFocus(
        (input as RegionProposalInput).commands || [],
      )
      return focus
        ? {
            targetKey: focus.regionKey,
            activity: 'Suggesting precise formatting',
            range: focus.range,
          }
        : null
    }
    case 'tool-proposeStructuredCommands': {
      const focus = firstStructuredCursorFocus(
        (input as StructuredProposalInput).commands || [],
      )
      return focus
        ? {
            targetKey: focus.nodeId,
            activity: 'Suggesting a change',
            range: focus.range,
          }
        : null
    }
    default:
      return null
  }
}

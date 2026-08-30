'use client'

/**
 * Full-page Docsmith chat for asking across the user's library and creating
 * documents from the same conversation.
 *
 * Layout: centered chat area (max-w-3xl), Docsmith branding at top,
 * scrollable message area in the middle, pinned composer at bottom
 * with source attachment, and quick-action pills below.
 *
 * Uses the `/api/chat/create` route which has a `createDocument`
 * client tool instead of proposeEdits/insertBlocks.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'
import { useChat } from '@ai-sdk/react'
import { DefaultChatTransport, type UIMessage } from 'ai'
import {
  Sparkles,
  Send,
  Loader2,
  X,
  FileText,
  Link as LinkIcon,
  Code2,
  Download,
  ExternalLink,
  FilePlus2,
  Square,
  Check,
  XCircle,
  ArrowRight,
  PanelLeftClose,
  PanelLeft,
  Paperclip,
  Database,
  FolderOpen,
  Search,
  Mic,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { renderChatMarkdown } from '@/lib/chat-markdown'
import { type AttachedSource } from '@/components/chat/source-picker'
import { AttachmentMenu } from '@/components/chat/attachment-menu'
import { importDocument, createBlankDocument } from '@/lib/actions/documents'
import { openDocumentAfterAsync } from '@/lib/open-document'
import { getLastCanvasStyle } from '@/lib/canvas-style'
import {
  createChatSession,
  copyChatSessionMessagesToDocument,
  getChatSession,
  getChatSessionCreations,
  getChatSessionMessages,
  recordChatSessionCreation,
  type ChatSessionMessage,
} from '@/lib/actions/chat-sessions'
import { ChatSidebar } from '@/components/chat/chat-sidebar'
import { AppNav } from '@/components/app-nav'
import { DocPreviewPane } from '@/components/chat/doc-preview-pane'
import { ImportDialog } from '@/components/import-dialog'
import { ArtifactImportDialog } from '@/components/artifact-import-dialog'
import { precompileHtml } from '@/lib/actions/precompile'
import { usePromptHistory } from '@/hooks/use-prompt-history'
import type { WorkspaceSearchStatus } from '@/lib/workspace-types'
import { DocsmithCharacter } from '@/components/docsmith/docsmith-character'
import { DocsmithLibraryVoiceMode } from '@/components/docsmith/docsmith-library-voice-mode'

// ── Types ──────────────────────────────────────────────────────────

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

type CreateDocumentInput = {
  title: string
  html: string
}

type KnowledgeSearchOutput = {
  query?: string
  error?: string
  sources?: Array<{
    citation: number
    documentId: string
    title: string
    url: string
    snippet: string
  }>
}

// ── Helpers ────────────────────────────────────────────────────────

/** Convert persisted chat rows back to the shape useChat expects. */
function rowsToUIMessages(rows: ChatSessionMessage[]): UIMessage[] {
  return rows.map((r) => {
    const parts = Array.isArray(r.parts)
      ? (r.parts as UIMessage['parts'])
      : [{ type: 'text' as const, text: r.content }]
    return {
      id: r.id,
      role: r.role,
      parts,
    }
  })
}

function createToolIds(messages: UIMessage[]): string[] {
  return messages.flatMap((message) =>
    message.parts
      .filter((part) => part.type === 'tool-createDocument')
      .map((part) => (part as ToolPart).toolCallId)
      .filter((id): id is string => Boolean(id)),
  )
}

// ── Main Component ─────────────────────────────────────────────────

export function DocsmithChatPage({
  knowledgeStatus = null,
  isAuthenticated = false,
}: {
  knowledgeStatus?: WorkspaceSearchStatus | null
  isAuthenticated?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [input, setInput] = useState('')

  // Session management -- null means "new chat" (empty state).
  // When the user sends their first message, a session is created in the DB.
  const [sessionId, setSessionId] = useState<string | null>(
    searchParams.get('session'),
  )
  const [sessionLoading, setSessionLoading] = useState(Boolean(searchParams.get('session')))
  const [sidebarRefreshKey, setSidebarRefreshKey] = useState(0)
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true)
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false)
  const [activeSessionTitle, setActiveSessionTitle] = useState<string | null>(null)

  // Source attachment state
  const [attachedSources, setAttachedSources] = useState<AttachedSource[]>([])

  // Attachment menu: programmatic open-to-document (from @ keystroke)
  const [attachMenuOpenTo, setAttachMenuOpenTo] = useState<'document' | null>(null)

  // Track sources used per assistant message
  const [sourcesUsed, setSourcesUsed] = useState<Map<number, AttachedSource[]>>(new Map())

  // Tool card state
  const [acceptedToolIds, setAcceptedToolIds] = useState<Set<string>>(() => new Set())
  const [rejectedToolIds, setRejectedToolIds] = useState<Set<string>>(() => new Set())

  // Quick action dialogs
  const [artifactOpen, setArtifactOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [creatingBlank, setCreatingBlank] = useState(false)
  const [voiceModeOpen, setVoiceModeOpen] = useState(false)
  const [voiceStartRequest, setVoiceStartRequest] = useState(0)

  // Document preview state (split pane)
  const [previewDoc, setPreviewDoc] = useState<{
    title: string
    html: string
    documentId?: string
  } | null>(null)
  const [mobilePreviewDoc, setMobilePreviewDoc] = useState<{
    title: string
    html: string
    documentId?: string
  } | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const promptHistory = usePromptHistory({ scope: 'chat-page', textareaRef, setInput })
  const scrollRef = useRef<HTMLDivElement>(null)
  const historyLoadVersion = useRef(0)
  const locallyCreatedSessionId = useRef<string | null>(null)
  const [pendingImages, setPendingImages] = useState<{ file: File; preview: string }[]>([])
  const [pendingFiles, setPendingFiles] = useState<File[]>([])

  // ── Image handling ──────────────────────────────────────────────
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
      pendingImages.forEach(img => URL.revokeObjectURL(img.preview))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSourceSelect = useCallback((source: AttachedSource) => {
    setAttachedSources((prev) => {
      const isDupe = prev.some((s) => {
        if (s.type === 'document' && source.type === 'document')
          return s.documentId === source.documentId
        if (s.type === 'url' && source.type === 'url') return s.url === source.url
        if (s.type === 'section' && source.type === 'section')
          return s.heading === source.heading
        return false
      })
      return isDupe ? prev : [...prev, source]
    })
    setInput((prev) => prev.replace(/@$/, ''))
  }, [])

  const handleRemoveSource = useCallback((index: number) => {
    setAttachedSources((prev) => prev.filter((_, i) => i !== index))
  }, [])

  // ── Chat transport ───────────────────────────────────────────────
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: '/api/chat/create',
      }),
    [],
  )

  const { messages, sendMessage, setMessages, status, stop, error } = useChat({
    transport,
  })

  const isStreaming = status === 'submitted' || status === 'streaming'

  // Load persisted chat history when switching sessions
  useEffect(() => {
    if (!sessionId) return
    if (locallyCreatedSessionId.current === sessionId) {
      locallyCreatedSessionId.current = null
      return
    }
    const loadVersion = ++historyLoadVersion.current
    let cancelled = false
    ;(async () => {
      const [rows, session, creations] = await Promise.all([
        getChatSessionMessages(sessionId),
        getChatSession(sessionId),
        getChatSessionCreations(sessionId),
      ])
      if (cancelled || loadVersion !== historyLoadVersion.current) return
      const loadedMessages = rowsToUIMessages(rows)
      setMessages(loadedMessages)
      const persistedAcceptedIds = creations.map((creation) => creation.tool_call_id)
      if (persistedAcceptedIds.length) {
        setAcceptedToolIds(new Set(persistedAcceptedIds))
      } else if (session?.document_id) {
        // Backward compatibility for sessions linked before per-tool-call
        // acceptance existed: the latest creation produced the linked doc.
        const legacyIds = createToolIds(loadedMessages)
        setAcceptedToolIds(new Set(legacyIds.slice(-1)))
      }
      setSessionLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId])

  const openDocumentPreview = useCallback((document: CreateDocumentInput) => {
    if (window.innerWidth < 1024) {
      setMobilePreviewDoc(document)
      return
    }
    setPreviewDoc(document)
  }, [])

  const openVoiceMode = useCallback((startImmediately = false) => {
    setVoiceModeOpen(true)
    if (startImmediately) setVoiceStartRequest((request) => request + 1)
  }, [])

  // Auto-scroll on new messages
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
  }, [messages, status])

  // Auto-open preview when a createDocument tool call appears
  useEffect(() => {
    if (!messages.length) return
    const last = messages[messages.length - 1] as AnyMessage
    if (last.role !== 'assistant') return
    for (const part of last.parts ?? []) {
      if ((part as ToolPart).type === 'tool-createDocument') {
        const input = (part as ToolPart).input as CreateDocumentInput | undefined
        if (input?.html && input?.title) {
          const toolCallId = (part as ToolPart).toolCallId ?? ''
          // Only auto-open if not already accepted/rejected
          if (!acceptedToolIds.has(toolCallId) && !rejectedToolIds.has(toolCallId)) {
            const timer = window.setTimeout(() => {
              openDocumentPreview({ title: input.title, html: input.html })
            }, 0)
            return () => window.clearTimeout(timer)
          }
        }
      }
    }
  }, [messages, acceptedToolIds, rejectedToolIds, openDocumentPreview])

  // ── Send handler ─────────────────────────────────────────────────

  const handleSend = useCallback(async () => {
    const trimmed = input.trim()
    if (
      (!trimmed && pendingImages.length === 0 && pendingFiles.length === 0) ||
      isStreaming ||
      sessionLoading
    ) return

    // Recall the prompt before anything that can fail, so a send that errors
    // out still leaves the text one Up-arrow away.
    promptHistory.record(trimmed)

    // Create a session on first message if we don't have one
    let activeSessionId = sessionId
    if (!activeSessionId) {
      const session = await createChatSession(trimmed.slice(0, 100))
      if (!session) {
        toast.error('Could not start chat session.')
        return
      }
      activeSessionId = session.id
      locallyCreatedSessionId.current = activeSessionId
      setSessionId(activeSessionId)
      setActiveSessionTitle(session.title)
      router.replace(`/chat?session=${activeSessionId}`, { scroll: false })
      setSidebarRefreshKey((k) => k + 1)
    }

    const sourcesForSend =
      attachedSources.length > 0 ? [...attachedSources] : undefined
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
      // Clean up image previews
      pendingImages.forEach(img => URL.revokeObjectURL(img.preview))
      setPendingImages([])
      setPendingFiles([])
    }

    if (sourcesForSend) {
      setSourcesUsed((prev) => {
        const next = new Map(prev)
        next.set(messages.length, sourcesForSend)
        return next
      })
    }

    try {
      sendMessage(
        { text: trimmed, ...(fileList ? { files: fileList } : {}) },
        {
          body: {
            sessionId: activeSessionId,
            sources: sourcesForSend,
          },
        },
      )
    } catch (e) {
      console.error('[docsmith-chat] send failed:', e)
      toast.error('Could not send message — please try again.')
    }
  }, [input, isStreaming, sendMessage, sessionId, attachedSources, messages.length, pendingImages, pendingFiles, promptHistory, router, sessionLoading])

  const handleNewChat = useCallback(() => {
    setMessages([])
    setAcceptedToolIds(new Set())
    setRejectedToolIds(new Set())
    setSourcesUsed(new Map())
    setPreviewDoc(null)
    setMobilePreviewDoc(null)
    setSessionLoading(false)
    historyLoadVersion.current += 1
    locallyCreatedSessionId.current = null
    setSessionId(null)
    setActiveSessionTitle(null)
    router.replace('/chat', { scroll: false })
  }, [router, setMessages])

  // Session switching from sidebar
  const handleSelectSession = useCallback((id: string) => {
    if (id === sessionId) return
    setMessages([])
    setAcceptedToolIds(new Set())
    setRejectedToolIds(new Set())
    setSourcesUsed(new Map())
    setPreviewDoc(null)
    setMobilePreviewDoc(null)
    setSessionLoading(true)
    locallyCreatedSessionId.current = null
    setSessionId(id)
    router.replace(`/chat?session=${id}`, { scroll: false })
  }, [router, sessionId, setMessages])

  // ── Create document handler (from tool card) ─────────────────────

  const handleAcceptCreate = useCallback(
    async (toolCallId: string, docInput: CreateDocumentInput): Promise<boolean> => {
      try {
        if (!docInput?.html) {
          toast.error('No document content found. The AI may still be generating.')
          return false
        }

        // Wrap in a proper HTML document if the AI output is bare body content
        let html = docInput.html
        if (!/<html[\s>]/i.test(html) && !/<!doctype/i.test(html)) {
          html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${docInput.title || 'Untitled'}</title></head>
<body>${html}</body>
</html>`
        }

        const doc = await importDocument(html, docInput.title, 'upload')
        setAcceptedToolIds((prev) => new Set(prev).add(toolCallId))
        localStorage.setItem('pendingClaimDocId', doc.id)

        // Persist this exact accepted tool call. Transcript copying is useful
        // in the editor, but must never strand an already-created document.
        if (sessionId) {
          try {
            await recordChatSessionCreation(sessionId, toolCallId, doc.id)
            setSidebarRefreshKey((k) => k + 1)
            void copyChatSessionMessagesToDocument(sessionId, doc.id).catch((error) => {
              console.error('[docsmith-chat] transcript copy failed:', error)
            })
          } catch (error) {
            console.error('[docsmith-chat] creation state save failed:', error)
            toast.warning('Document created, but its chat link could not be saved.')
          }
        }

        toast.success('Document created! Opening in editor...')
        router.push(`/documents/${doc.id}`)
        return true
      } catch (e) {
        console.error('[docsmith-chat] create failed:', e)
        toast.error(
          e instanceof Error
            ? `Failed to create document: ${e.message}`
            : 'Failed to create document. Please try again.',
        )
        return false
      }
    },
    [router, sessionId],
  )

  const handleRejectCreate = useCallback((toolCallId: string) => {
    setRejectedToolIds((prev) => new Set(prev).add(toolCallId))
  }, [])

  // ── Quick actions ────────────────────────────────────────────────

  const handleCreateBlank = useCallback(async () => {
    if (creatingBlank) return
    setCreatingBlank(true)
    try {
      // No picker here — keep the chat quick-action one click; reuse the
      // canvas style the user last chose on the dashboard.
      const doc = await createBlankDocument(undefined, getLastCanvasStyle())
      openDocumentAfterAsync(router, `/documents/${doc.id}`, true)
    } catch {
      toast.error('Could not create blank page.')
    } finally {
      setCreatingBlank(false)
    }
  }, [creatingBlank, router])

  const handleVoiceCreate = useCallback(
    async ({ title, html }: CreateDocumentInput) => {
      let normalizedHtml = html
      if (!/<html[\s>]/i.test(normalizedHtml) && !/<!doctype/i.test(normalizedHtml)) {
        normalizedHtml = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${title || 'Untitled'}</title></head>
<body>${normalizedHtml}</body>
</html>`
      }

      const doc = await importDocument(normalizedHtml, title, 'upload')
      localStorage.setItem('pendingClaimDocId', doc.id)
      const voicePreview = { title, html: normalizedHtml, documentId: doc.id }
      if (window.innerWidth < 1024) {
        setMobilePreviewDoc(voicePreview)
      } else {
        setPreviewDoc(voicePreview)
      }
      toast.success('Document created. It is ready to preview or open.')
      return { documentId: doc.id, url: `/documents/${doc.id}` }
    },
    [],
  )

  // ── Auto-resize textarea ─────────────────────────────────────────

  const adjustTextarea = useCallback(() => {
    const ta = textareaRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`
  }, [])

  useEffect(() => {
    adjustTextarea()
  }, [input, adjustTextarea])

  // ── Render ───────────────────────────────────────────────────────

  const hasMessages = messages.length > 0

  // ── Composer (shared between centered empty-state and pinned with-messages) ──

  const composerJsx = (
    <>
      {/* Source pills */}
      {attachedSources.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {attachedSources.map((source, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 rounded-full border border-border bg-muted/60 pl-2 pr-1 py-0.5 text-xs"
            >
              {source.type === 'document' ? (
                <FileText className="size-3 text-accent shrink-0" />
              ) : (
                <LinkIcon className="size-3 text-accent shrink-0" />
              )}
              <span className="truncate max-w-[160px] text-foreground/80">
                {source.type === 'document'
                  ? source.title || 'Untitled'
                  : source.type === 'url'
                    ? source.title || truncateUrl(source.url)
                    : 'heading' in source ? source.heading : 'Source'}
              </span>
              <button
                onClick={() => handleRemoveSource(i)}
                className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Attachment previews (images + files) */}
      {(pendingImages.length > 0 || pendingFiles.length > 0) && (
        <div className="flex gap-2 flex-wrap">
          {pendingImages.map((img, i) => (
            <div key={`img-${i}`} className="relative group">
              <img
                src={img.preview}
                alt={img.file.name}
                className="h-16 w-16 rounded-lg object-cover border border-border"
              />
              <button
                onClick={() => removeImage(i)}
                className="absolute -top-1.5 -right-1.5 rounded-full bg-foreground/80 text-background p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
          {pendingFiles.map((file, i) => (
            <div
              key={`file-${i}`}
              className="relative group flex items-center gap-1.5 h-10 px-2.5 rounded-lg border border-border bg-muted/40 text-xs"
            >
              <Paperclip className="size-3 text-muted-foreground shrink-0" />
              <span className="max-w-[120px] truncate">{file.name}</span>
              <button
                onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                className="rounded-full bg-foreground/80 text-background p-0.5 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer ml-1"
              >
                <X className="size-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Textarea + send */}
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
              if (
                val.endsWith('@') &&
                (val.length === 1 || val.charAt(val.length - 2) === ' ')
              ) {
                setAttachMenuOpenTo('document')
                // Remove the trailing @ since the menu is opening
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
            placeholder={
              sessionLoading
                ? 'Loading conversation...'
                : hasMessages
                ? 'Ask a follow-up or describe something to create...'
                : 'Ask about your docs or describe something to create...'
            }
            disabled={sessionLoading}
            rows={1}
            className={cn(
              'w-full resize-none text-sm rounded-xl px-4 py-3 pr-28 focus:outline-none transition-all',
              hasMessages
                ? 'border border-border focus:ring-2 focus:ring-citron-signal/20 focus:border-accent'
                : 'border-2 border-border bg-card shadow-md focus:ring-2 focus:ring-citron-signal/30 focus:border-accent focus:shadow-lg',
            )}
            style={{ minHeight: hasMessages ? '48px' : '56px' }}
          />
          <div className={cn(
            'absolute right-2 flex items-center gap-1',
            hasMessages ? 'bottom-2' : 'bottom-2.5',
          )}>
            <button
              type="button"
              onClick={() => openVoiceMode(true)}
              className="grid size-7 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal dark:hover:bg-blue-950/50 dark:hover:text-blue-300"
              title="Talk to Docsmith"
              aria-label="Talk to Docsmith"
            >
              <Mic className="size-3.5" />
            </button>
            <AttachmentMenu
              onImageFiles={(files) => addImageFiles(files)}
              onFiles={(files) => setPendingFiles(prev => [...prev, ...Array.from(files)])}
              onSourceSelect={handleSourceSelect}
              openTo={attachMenuOpenTo}
              onOpenChange={(open) => {
                if (!open) setAttachMenuOpenTo(null)
              }}
            />
            {isStreaming ? (
              <button
                onClick={() => stop()}
                className="rounded-lg p-1.5 bg-foreground/10 text-foreground hover:bg-foreground/20 transition-colors cursor-pointer"
                title="Stop generating"
              >
                <Square className="size-3.5" />
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={
                  sessionLoading ||
                  (!input.trim() && pendingImages.length === 0 && pendingFiles.length === 0)
                }
                className="rounded-lg p-1.5 bg-accent text-accent-foreground hover:bg-accent-deep transition-colors disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                title="Send (Enter)"
              >
                <Send className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className={cn(
        'flex items-center gap-2 mt-3 flex-wrap',
        !hasMessages && 'justify-center',
      )}>
        {!hasMessages && knowledgeStatus && (
          <button
            type="button"
            onClick={() => {
              setInput('What are the most important themes across my documents?')
              textareaRef.current?.focus()
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Database className="size-3" />
            {knowledgeStatus.indexedDocumentCount} searchable docs
          </button>
        )}
        <QuickAction
          icon={<Search className="size-3" />}
          label="Ask my docs"
          onClick={() => {
            setInput('What did I decide about ')
            textareaRef.current?.focus()
          }}
        />
        <QuickAction
          icon={<Sparkles className="size-3" />}
          label="Create a doc"
          onClick={() => {
            setInput('Create a polished document about ')
            textareaRef.current?.focus()
          }}
        />
        <QuickAction
          icon={<Code2 className="size-3" />}
          label="Import artifact"
          onClick={() => setArtifactOpen(true)}
        />
        <QuickAction
          icon={<Download className="size-3" />}
          label="Import a doc"
          onClick={() => setImportOpen(true)}
        />
        <QuickAction
          icon={<FilePlus2 className="size-3" />}
          label="Blank page"
          onClick={handleCreateBlank}
          loading={creatingBlank}
        />
      </div>
    </>
  )

  // ── Dialogs (always mounted) ─────────────────────────────────────

  const dialogs = (
    <>
      <ArtifactImportDialog
        open={artifactOpen}
        onOpenChange={setArtifactOpen}
        onImport={() => router.refresh()}
        openInNewTab
      />
      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={() => router.refresh()}
        hideTrigger
        openInNewTab
        initialMode="link"
      />
    </>
  )

  // ── Sidebar + main content layout ─────────────────────────────────

  const chatContent = sessionLoading ? (
    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
      <Loader2 className="mr-2 size-4 animate-spin" />
      Loading conversation&hellip;
    </div>
  ) : !hasMessages ? (
    // Empty state: centered vertically
    <div className="flex flex-col h-full">
      <div className="flex-1 flex items-center justify-center px-4 pb-12 sm:px-6">
        <div className="w-full max-w-2xl">
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="relative -mb-1 h-28 w-28">
              <DocsmithCharacter
                status={isStreaming ? 'thinking' : 'idle'}
                audioLevel={0}
                className="h-28 w-28"
                title={isStreaming ? 'Docsmith is thinking' : 'Docsmith is ready'}
              />
            </div>
            <h1 className="font-serif text-3xl font-semibold tracking-[-0.02em]">Docsmith</h1>
            <p className="mt-2 max-w-md text-sm text-muted-foreground">
              Ask across your library, create a polished document, or talk it through out loud.
            </p>
            <button
              type="button"
              onClick={() => openVoiceMode(true)}
              className="mt-4 inline-flex h-9 items-center gap-2 rounded-full bg-blue-600 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            >
              <Mic className="size-3.5" />
              Talk to Docsmith
            </button>
          </div>
          {composerJsx}
        </div>
      </div>
    </div>
  ) : (
    // With messages: scrollable + pinned composer
    <div className="flex flex-col h-full">
      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6">
          <div className="space-y-5 pb-6">
            {(messages as AnyMessage[]).map((m, idx) => {
              const msgSources =
                m.role === 'assistant' && idx > 0
                  ? sourcesUsed.get(idx - 1)
                  : undefined
              return (
                <MessageView
                  key={m.id}
                  message={m}
                  acceptedToolIds={acceptedToolIds}
                  rejectedToolIds={rejectedToolIds}
                  onAcceptCreate={handleAcceptCreate}
                  onRejectCreate={handleRejectCreate}
                  onPreviewCreate={openDocumentPreview}
                  sourcesUsed={msgSources}
                />
              )
            })}
            {isStreaming && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground pl-1">
                <Loader2 className="size-3 animate-spin" />
                Docsmith is thinking&hellip;
              </div>
            )}
            {error && (
              <div className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                {error.message || 'Something went wrong. Please try again.'}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="shrink-0 border-t border-border bg-background">
        <div className="mx-auto max-w-3xl px-4 py-3 sm:px-6">
          {composerJsx}
        </div>
      </div>
    </div>
  )

  const renderChatSidebar = (closeMobile: boolean) => (
    <ChatSidebar
      activeSessionId={sessionId}
      onSelectSession={(id) => {
        handleSelectSession(id)
        if (closeMobile) setMobileHistoryOpen(false)
      }}
      onNewChat={() => {
        handleNewChat()
        if (closeMobile) setMobileHistoryOpen(false)
      }}
      onActiveTitleChange={setActiveSessionTitle}
      inSheet={closeMobile}
      refreshKey={sidebarRefreshKey}
    />
  )

  return (
    <div className="flex h-screen flex-col bg-background">
      <AppNav active="chat" />
      <div className="relative flex flex-1 min-h-0">
        <div
          className={cn(
            'hidden h-full shrink-0 overflow-hidden transition-[width,opacity] duration-200 ease-out motion-reduce:transition-none lg:block',
            desktopSidebarOpen ? 'w-[17rem] opacity-100' : 'w-0 opacity-0',
          )}
        >
          <div className="h-full w-[17rem]">
            {renderChatSidebar(false)}
          </div>
        </div>

        {/* Main area -- splits into chat + preview when a doc is previewed */}
        <div className={cn('flex min-w-0 flex-1 flex-col', previewDoc && 'lg:flex-row')}>
          {/* Chat column */}
          <div className={cn(
            'flex min-w-0 flex-1 flex-col',
            previewDoc && 'lg:w-1/2 lg:flex-none',
          )}>
            {/* Header */}
            <header className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-background/95 px-3 sm:px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  onClick={() => {
                    if (window.innerWidth < 1024) {
                      setMobileHistoryOpen(true)
                    } else {
                      setDesktopSidebarOpen((open) => !open)
                    }
                  }}
                  className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                  title="Toggle chat history"
                  aria-label="Toggle chat history"
                >
                  <PanelLeft className="size-4 lg:hidden" />
                  {desktopSidebarOpen ? (
                    <PanelLeftClose className="hidden size-4 lg:block" />
                  ) : (
                    <PanelLeft className="hidden size-4 lg:block" />
                  )}
                </button>
                <Link
                  href="/documents"
                  className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal sm:hidden"
                  title="Back to document library"
                  aria-label="Back to document library"
                >
                  <FolderOpen className="size-4" />
                </Link>
                <span className="hidden text-xs text-muted-foreground sm:inline">Docsmith</span>
                <span className="hidden text-muted-foreground/50 sm:inline" aria-hidden="true">/</span>
                <p className="truncate text-sm font-medium text-foreground">
                  {activeSessionTitle || 'New conversation'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openVoiceMode(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70"
                title="Talk to Docsmith"
              >
                <Mic className="size-3.5" />
                <span className="hidden sm:inline">Voice</span>
              </button>
            </header>

            {/* Chat content */}
            {chatContent}
          </div>

          {/* Document preview pane */}
          {previewDoc && (
            <div className="hidden h-full w-1/2 shrink-0 lg:block">
              <DocPreviewPane
                title={previewDoc.title}
                html={previewDoc.html}
                onClose={() => setPreviewDoc(null)}
                onOpenDocument={
                  previewDoc.documentId
                    ? () => router.push(`/documents/${previewDoc.documentId}`)
                    : undefined
                }
              />
            </div>
          )}
        </div>
      </div>

      <Sheet open={mobileHistoryOpen} onOpenChange={setMobileHistoryOpen}>
        <SheetContent side="left" className="w-[min(92vw,20rem)] gap-0 p-0 sm:max-w-none">
          <SheetTitle className="sr-only">Docsmith chat history</SheetTitle>
          <SheetDescription className="sr-only">
            Browse, search, rename, or delete your Docsmith conversations.
          </SheetDescription>
          {renderChatSidebar(true)}
        </SheetContent>
      </Sheet>

      <Sheet
        open={Boolean(mobilePreviewDoc)}
        onOpenChange={(open) => {
          if (!open) setMobilePreviewDoc(null)
        }}
      >
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-none [&>button]:hidden">
          <SheetTitle className="sr-only">
            {mobilePreviewDoc?.title || 'Document preview'}
          </SheetTitle>
          <SheetDescription className="sr-only">
            Preview the document Docsmith prepared before opening it in the editor.
          </SheetDescription>
          {mobilePreviewDoc && (
            <DocPreviewPane
              title={mobilePreviewDoc.title}
              html={mobilePreviewDoc.html}
              onClose={() => setMobilePreviewDoc(null)}
              onOpenDocument={
                mobilePreviewDoc.documentId
                  ? () => router.push(`/documents/${mobilePreviewDoc.documentId}`)
                  : undefined
              }
            />
          )}
        </SheetContent>
      </Sheet>

      {dialogs}

      <DocsmithLibraryVoiceMode
        open={voiceModeOpen}
        onOpenChange={setVoiceModeOpen}
        startRequest={voiceStartRequest}
        isAuthenticated={isAuthenticated}
        indexedDocumentCount={knowledgeStatus?.indexedDocumentCount ?? 0}
        contextSources={attachedSources}
        onCreateDocument={handleVoiceCreate}
      />
    </div>
  )
}

// ── Quick Action Pill ──────────────────────────────────────────────

function QuickAction({
  icon,
  label,
  onClick,
  loading,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  loading?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-50 cursor-pointer"
    >
      {loading ? <Loader2 className="size-3 animate-spin" /> : icon}
      {label}
    </button>
  )
}

// ── Message View ───────────────────────────────────────────────────

function MessageView({
  message,
  acceptedToolIds,
  rejectedToolIds,
  onAcceptCreate,
  onRejectCreate,
  onPreviewCreate,
  sourcesUsed,
}: {
  message: AnyMessage
  acceptedToolIds: Set<string>
  rejectedToolIds: Set<string>
  onAcceptCreate: (toolCallId: string, input: CreateDocumentInput) => Promise<boolean>
  onRejectCreate: (toolCallId: string) => void
  onPreviewCreate: (input: CreateDocumentInput) => void
  sourcesUsed?: AttachedSource[]
}) {
  const isUser = message.role === 'user'
  const parts = message.parts ?? []

  return (
    <div className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <div
        className={cn(
          'max-w-[85%] space-y-2',
          isUser
            ? 'bg-accent text-accent-foreground rounded-2xl rounded-br-md px-3.5 py-2.5'
            : 'text-foreground',
        )}
      >
        {parts.map((part, i) => {
          // Render image/file attachments
          const filePart = part as { type: string; mediaType?: string; url?: string; filename?: string }
          if (filePart.type === 'file' && filePart.mediaType?.startsWith('image/') && filePart.url) {
            return (
              <img
                key={i}
                src={filePart.url}
                alt={filePart.filename || 'Attached image'}
                className="max-w-full max-h-64 rounded-lg object-contain"
              />
            )
          }
          if (part.type === 'text') {
            const text = (part as { text?: string }).text ?? ''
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
          if (part.type === 'tool-createDocument') {
            const tp = part as ToolPart
            const docInput = tp.input as CreateDocumentInput | undefined
            const toolCallId = tp.toolCallId ?? `${message.id}-${i}`
            if (!docInput?.html) return null
            return (
              <CreateDocumentCard
                key={i}
                toolCallId={toolCallId}
                input={docInput}
                accepted={acceptedToolIds.has(toolCallId)}
                rejected={rejectedToolIds.has(toolCallId)}
                onAccept={() => onAcceptCreate(toolCallId, docInput)}
                onReject={() => onRejectCreate(toolCallId)}
                onPreview={() => onPreviewCreate(docInput)}
              />
            )
          }
          // webSearch tool results — just show a subtle indicator
          if (typeof part.type === 'string' && part.type === 'tool-webSearch') {
            return (
              <div key={i} className="text-xs text-muted-foreground flex items-center gap-1.5 py-1">
                <Sparkles className="size-3" />
                Searched the web
              </div>
            )
          }
          if (typeof part.type === 'string' && part.type === 'tool-searchMyDocuments') {
            const tp = part as ToolPart
            const output = tp.output as KnowledgeSearchOutput | undefined
            const searching = tp.state !== 'output-available' || !output
            return (
              <KnowledgeSearchCard
                key={i}
                output={output}
                searching={searching}
              />
            )
          }
          return null
        })}
        {/* Sources used indicator */}
        {sourcesUsed && sourcesUsed.length > 0 && !isUser && (
          <div className="flex flex-wrap gap-1 pt-1">
            {sourcesUsed.map((s, i) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground"
              >
                {s.type === 'document' ? (
                  <FileText className="size-2.5" />
                ) : (
                  <LinkIcon className="size-2.5" />
                )}
                {s.type === 'document'
                  ? s.title || 'Untitled'
                  : s.type === 'url'
                    ? truncateUrl(s.url)
                    : 'heading' in s ? s.heading : 'Source'}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function KnowledgeSearchCard({
  output,
  searching,
}: {
  output?: KnowledgeSearchOutput
  searching: boolean
}) {
  const sources = output?.sources ?? []

  if (searching) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
        <Loader2 className="size-3 animate-spin" />
        Searching your HTML Docs&hellip;
      </div>
    )
  }

  if (output?.error) {
    return (
      <div className="rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
        {output.error}
      </div>
    )
  }

  if (!sources.length) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/35 px-3 py-2 text-xs text-muted-foreground">
        <Database className="size-3" />
        No relevant passages found in your library.
      </div>
    )
  }

  return (
    <details className="group rounded-xl border border-border bg-card shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-medium text-foreground marker:content-none">
        <Database className="size-3.5 text-accent" />
        Searched your HTML Docs
        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
          {sources.length} {sources.length === 1 ? 'source' : 'sources'}
        </span>
        <span className="ml-auto text-[10px] font-normal text-muted-foreground group-open:hidden">
          Show
        </span>
        <span className="ml-auto hidden text-[10px] font-normal text-muted-foreground group-open:inline">
          Hide
        </span>
      </summary>
      <div className="space-y-1 border-t border-border px-2 py-2">
        {sources.map((source) => (
          <a
            key={`${source.documentId}-${source.citation}`}
            href={source.url || `/documents/${source.documentId}`}
            target="_blank"
            rel="noreferrer"
            className="flex gap-2 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
          >
            <span className="flex size-5 shrink-0 items-center justify-center rounded bg-accent-soft text-[10px] font-semibold text-foreground">
              {source.citation}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-medium text-foreground">
                {source.title}
              </span>
              <span className="mt-0.5 block line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
                {source.snippet}
              </span>
            </span>
            <ExternalLink className="ml-auto mt-0.5 size-3 shrink-0 text-muted-foreground" />
          </a>
        ))}
      </div>
    </details>
  )
}

// ── Create Document Card ───────────────────────────────────────────

function CreateDocumentCard({
  toolCallId,
  input,
  accepted,
  rejected,
  onAccept,
  onReject,
  onPreview,
}: {
  toolCallId: string
  input: CreateDocumentInput
  accepted: boolean
  rejected: boolean
  onAccept: () => Promise<boolean>
  onReject: () => void
  onPreview: () => void
}) {
  const [loading, setLoading] = useState(false)
  const resolved = accepted || rejected

  const handleAccept = async () => {
    setLoading(true)
    const succeeded = await onAccept()
    if (!succeeded) setLoading(false)
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm my-2">
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2">
          <FileText className="size-4 text-accent" />
          <span className="text-sm font-semibold">{input.title}</span>
        </div>
        {accepted && (
          <span className="text-xs flex items-center gap-1" style={{ color: 'var(--callout-green)' }}>
            <Check className="size-3" />
            Created
          </span>
        )}
        {rejected && (
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <XCircle className="size-3" />
            Dismissed
          </span>
        )}
      </div>

      {/* Preview iframe -- click to open full preview */}
      <button
        type="button"
        onClick={onPreview}
        className="w-full bg-white cursor-pointer hover:opacity-90 transition-opacity"
        title="Click to preview full document"
      >
        <PrecompiledPreview html={input.html} title={input.title} />
      </button>

      {/* Action buttons */}
      {!resolved && (
        <div className="flex items-center gap-2 px-4 py-3 border-t" style={{ borderColor: 'var(--border)' }}>
          <Button
            onClick={onPreview}
            variant="outline"
            size="sm"
            className="gap-1.5"
          >
            <ExternalLink className="size-3.5" />
            Preview
          </Button>
          <Button
            onClick={handleAccept}
            disabled={loading}
            size="sm"
            className="gap-1.5"
          >
            {loading ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Creating&hellip;
              </>
            ) : (
              <>
                <ArrowRight className="size-3.5" />
                Open in editor
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={onReject}
            disabled={loading}
            className="text-muted-foreground"
          >
            Dismiss
          </Button>
        </div>
      )}
    </div>
  )
}

// ── Helpers ────────────────────────────────────────────────────────

function truncateUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname.length > 20 ? u.pathname.slice(0, 20) + '…' : u.pathname
    return u.hostname + path
  } catch {
    return url.length > 30 ? url.slice(0, 30) + '…' : url
  }
}

/**
 * Inline preview iframe that precompiles Tailwind server-side before
 * rendering, eliminating FOUC. Shows a loading spinner until ready.
 */
function PrecompiledPreview({ html, title }: { html: string; title: string }) {
  const [compiled, setCompiled] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    precompileHtml(html).then((result) => {
      if (!cancelled) setCompiled(result)
    })
    return () => { cancelled = true }
  }, [html])

  if (!compiled) {
    return (
      <div className="w-full flex items-center justify-center" style={{ height: '280px' }}>
        <div className="size-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-muted-foreground" />
      </div>
    )
  }

  return (
    <iframe
      title={`Preview: ${title}`}
      className="w-full pointer-events-none"
      style={{ height: '280px' }}
      sandbox="allow-same-origin"
      srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:20px;font-family:system-ui,-apple-system,sans-serif;color:#1a1a1a;line-height:1.6}img{max-width:100%;height:auto}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px}th{background:#f5f5f5;font-weight:600}</style></head><body>${compiled}</body></html>`}
    />
  )
}

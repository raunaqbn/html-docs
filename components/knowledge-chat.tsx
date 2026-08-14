'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Copy,
  Database,
  ExternalLink,
  Loader2,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  deletePersonalKnowledgeThread,
  renamePersonalKnowledgeThread,
  searchPersonalKnowledgeThreads,
  setKnowledgeChatMessageFeedback,
} from '@/lib/actions/knowledge-chat'
import type {
  KnowledgeChatMessage,
  KnowledgeChatThread,
} from '@/lib/knowledge-chat-types'
import type {
  WorkspaceAskSource,
  WorkspaceSearchStatus,
} from '@/lib/workspace-types'
import { cn } from '@/lib/utils'

const STARTERS = [
  'What decisions have I documented recently?',
  'Find the documents about onboarding',
  'Summarize the recurring themes across my docs',
  'Where did I write about pricing or packaging?',
]

type AskResponse = {
  thread: KnowledgeChatThread
  userMessage: KnowledgeChatMessage
  assistantMessage: KnowledgeChatMessage
  error?: string
}

function relativeTime(value: string | null): string {
  if (!value) return 'Not indexed yet'
  const elapsed = Date.now() - new Date(value).getTime()
  if (!Number.isFinite(elapsed) || elapsed < 60_000) return 'just now'
  const minutes = Math.floor(elapsed / 60_000)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return days < 7 ? `${days}d ago` : new Date(value).toLocaleDateString()
}

function CitedAnswer({ content, sources }: { content: string; sources: WorkspaceAskSource[] }) {
  const sourceByCitation = new Map(sources.map((source) => [source.citation, source]))
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-7 text-foreground">
      {content.split(/(\[\d+\])/g).map((part, index) => {
        const match = part.match(/^\[(\d+)\]$/)
        if (!match) return <span key={index}>{part}</span>
        const source = sourceByCitation.get(Number(match[1]))
        if (!source) return null
        return (
          <a
            key={index}
            href={source.url || `/d/${source.documentId}`}
            className="mx-0.5 inline-flex min-w-5 items-center justify-center rounded bg-citron-wash px-1.5 py-0.5 align-text-top text-xs font-bold text-foreground transition-colors hover:bg-citron-mark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            title={`Open ${source.title}`}
          >
            {source.citation}
          </a>
        )
      })}
    </div>
  )
}

function ThreadRail({
  threads,
  activeThreadId,
  onSelect,
  onNew,
  onRename,
  onDelete,
}: {
  threads: KnowledgeChatThread[]
  activeThreadId: string | null
  onSelect: (threadId: string) => void
  onNew: () => void
  onRename: (thread: KnowledgeChatThread, title: string) => Promise<void>
  onDelete: (thread: KnowledgeChatThread) => Promise<void>
}) {
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<KnowledgeChatThread[]>([])
  const [searchResultQuery, setSearchResultQuery] = useState('')
  const [searchingHistory, setSearchingHistory] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const normalizedSearch = search.trim().toLowerCase()

  useEffect(() => {
    if (!normalizedSearch) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      setSearchingHistory(true)
      searchPersonalKnowledgeThreads(normalizedSearch)
        .then((results) => {
          if (cancelled) return
          setSearchResults(results)
          setSearchResultQuery(normalizedSearch)
        })
        .catch(() => {
          if (!cancelled) toast.error('Could not search conversation history')
        })
        .finally(() => {
          if (!cancelled) setSearchingHistory(false)
        })
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [normalizedSearch])

  const filtered = useMemo(() => {
    if (!normalizedSearch) return threads
    return searchResultQuery === normalizedSearch
      ? searchResults
      : threads.filter((thread) => thread.title.toLowerCase().includes(normalizedSearch))
  }, [normalizedSearch, searchResultQuery, searchResults, threads])

  return (
    <div className="flex h-full min-h-0 flex-col bg-muted/25">
      <div className="border-b border-border p-3">
        <Button className="w-full justify-start" onClick={onNew}>
          <Plus className="size-4" /> New conversation
        </Button>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search all conversations"
            aria-label="Search conversations"
            className="h-9 bg-background pl-9 text-xs"
          />
          {searchingHistory && (
            <Loader2 className="absolute right-3 top-1/2 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <div className="px-2 pb-2 pt-1 text-[11px] font-semibold text-muted-foreground">
          History
        </div>
        {filtered.length === 0 ? (
          <p className="px-2 py-6 text-xs leading-5 text-muted-foreground">
            {threads.length === 0
              ? 'Your conversations will appear here after you ask your first question.'
              : 'No conversations match that search.'}
          </p>
        ) : (
          <div className="space-y-0.5">
            {filtered.map((thread) => {
              const active = thread.id === activeThreadId
              return (
                <div
                  key={thread.id}
                  className={cn(
                    'group flex items-center rounded-lg transition-colors',
                    active ? 'bg-accent-soft' : 'hover:bg-muted/70',
                  )}
                >
                  {editingId === thread.id ? (
                    <form
                      className="flex min-w-0 flex-1 items-center gap-1 p-1.5"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void onRename(thread, editingTitle).then(() => setEditingId(null))
                      }}
                    >
                      <Input
                        autoFocus
                        value={editingTitle}
                        maxLength={80}
                        onChange={(event) => setEditingTitle(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') setEditingId(null)
                        }}
                        className="h-8 min-w-0 text-xs"
                        aria-label="Conversation title"
                      />
                      <Button size="icon" variant="ghost" className="size-7" type="submit" title="Save title">
                        <Check className="size-3.5" />
                      </Button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onSelect(thread.id)}
                        className="min-w-0 flex-1 px-2.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-citron-signal"
                      >
                        <span className="block truncate text-xs font-medium text-foreground">
                          {thread.title}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-muted-foreground">
                          {relativeTime(thread.updatedAt)}
                        </span>
                      </button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="mr-1 size-7 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 data-[state=open]:opacity-100"
                            aria-label={`Actions for ${thread.title}`}
                          >
                            <MoreHorizontal className="size-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => {
                              setEditingId(thread.id)
                              setEditingTitle(thread.title)
                            }}
                          >
                            <Pencil /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onSelect={() => void onDelete(thread)}>
                            <Trash2 /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function SourceList({ sources }: { sources: WorkspaceAskSource[] }) {
  if (!sources.length) return null
  return (
    <details className="group mt-5 border-t border-border pt-4">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
        {sources.length} cited source{sources.length === 1 ? '' : 's'}
      </summary>
      <div className="mt-3 divide-y divide-border border-y border-border">
        {sources.map((source) => (
          <a
            key={`${source.documentId}-${source.citation}`}
            href={source.url || `/d/${source.documentId}`}
            className="group/source grid gap-1.5 py-3 sm:grid-cols-[28px_minmax(0,180px)_1fr_auto] sm:items-center"
          >
            <span className="flex size-6 items-center justify-center rounded bg-citron-wash text-xs font-bold">
              {source.citation}
            </span>
            <strong className="truncate text-xs">{source.title}</strong>
            <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">
              {source.snippet}
            </span>
            <ExternalLink className="hidden size-3.5 text-muted-foreground transition-colors group-hover/source:text-foreground sm:block" />
          </a>
        ))}
      </div>
    </details>
  )
}

export function KnowledgeChat({
  initialThreads,
  initialThreadId,
  initialMessages,
  status,
}: {
  initialThreads: KnowledgeChatThread[]
  initialThreadId: string | null
  initialMessages: KnowledgeChatMessage[]
  status: WorkspaceSearchStatus
}) {
  const router = useRouter()
  const [threads, setThreads] = useState(initialThreads)
  const [activeThreadId, setActiveThreadId] = useState(initialThreadId)
  const [messages, setMessages] = useState(initialMessages)
  const [question, setQuestion] = useState('')
  const [asking, setAsking] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [headerEditing, setHeaderEditing] = useState(false)
  const [headerTitle, setHeaderTitle] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [asking, messages])

  const activeThread = threads.find((thread) => thread.id === activeThreadId) ?? null
  const statusLabel = status.isReady
    ? `${status.indexedDocumentCount} documents searchable`
    : `${status.indexedDocumentCount} of ${status.documentCount} documents searchable`

  const selectThread = (threadId: string) => {
    setHistoryOpen(false)
    router.push(`/ask?thread=${encodeURIComponent(threadId)}`)
  }

  const startNew = () => {
    setHistoryOpen(false)
    setActiveThreadId(null)
    setMessages([])
    setQuestion('')
    router.push('/ask')
    window.setTimeout(() => textareaRef.current?.focus(), 0)
  }

  const renameThread = async (thread: KnowledgeChatThread, title: string) => {
    const nextTitle = title.trim()
    if (!nextTitle || nextTitle === thread.title) return
    try {
      await renamePersonalKnowledgeThread(thread.id, nextTitle)
      setThreads((items) => items.map((item) => item.id === thread.id
        ? { ...item, title: nextTitle, updatedAt: new Date().toISOString() }
        : item))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not rename conversation')
    }
  }

  const deleteThread = async (thread: KnowledgeChatThread) => {
    if (!window.confirm(`Delete “${thread.title}”? This cannot be undone.`)) return
    try {
      await deletePersonalKnowledgeThread(thread.id)
      const remaining = threads.filter((item) => item.id !== thread.id)
      setThreads(remaining)
      if (activeThreadId === thread.id) {
        const next = remaining[0]
        if (next) selectThread(next.id)
        else startNew()
      }
      toast.success('Conversation deleted')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete conversation')
    }
  }

  const ask = async (value = question) => {
    const trimmed = value.trim()
    if (trimmed.length < 2 || asking) return
    const optimisticId = `pending-${Date.now()}`
    const optimistic: KnowledgeChatMessage = {
      id: optimisticId,
      threadId: activeThreadId ?? 'new',
      role: 'user',
      content: trimmed,
      sources: [],
      mode: null,
      feedback: null,
      createdAt: new Date().toISOString(),
    }
    setMessages((items) => [...items, optimistic])
    setQuestion('')
    setAsking(true)
    if (textareaRef.current) textareaRef.current.style.height = 'auto'

    try {
      const response = await fetch('/api/knowledge/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, threadId: activeThreadId }),
      })
      const payload = await response.json() as AskResponse
      if (!response.ok) throw new Error(payload.error || 'Could not answer that question')

      setActiveThreadId(payload.thread.id)
      setMessages((items) => [
        ...items.filter((message) => message.id !== optimisticId),
        payload.userMessage,
        payload.assistantMessage,
      ])
      setThreads((items) => [
        payload.thread,
        ...items.filter((thread) => thread.id !== payload.thread.id),
      ])
      router.replace(`/ask?thread=${encodeURIComponent(payload.thread.id)}`, { scroll: false })
    } catch (error) {
      setMessages((items) => items.filter((message) => message.id !== optimisticId))
      setQuestion(trimmed)
      toast.error(error instanceof Error ? error.message : 'Could not answer that question')
    } finally {
      setAsking(false)
      window.setTimeout(() => textareaRef.current?.focus(), 0)
    }
  }

  const copyAnswer = async (message: KnowledgeChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedId(message.id)
      window.setTimeout(() => setCopiedId(null), 1_500)
    } catch {
      toast.error('Could not copy the answer')
    }
  }

  const submitFeedback = async (
    message: KnowledgeChatMessage,
    feedback: 'helpful' | 'not_helpful',
  ) => {
    if (message.feedback === feedback) return
    const previous = message.feedback
    setMessages((items) => items.map((item) => item.id === message.id ? { ...item, feedback } : item))
    try {
      await setKnowledgeChatMessageFeedback(message.id, feedback)
    } catch {
      setMessages((items) => items.map((item) => item.id === message.id ? { ...item, feedback: previous } : item))
      toast.error('Could not save feedback')
    }
  }

  const rail = (
    <ThreadRail
      threads={threads}
      activeThreadId={activeThreadId}
      onSelect={selectThread}
      onNew={startNew}
      onRename={renameThread}
      onDelete={deleteThread}
    />
  )

  return (
    <div className="flex h-full min-h-0 flex-1 bg-background">
      <aside className="hidden w-[268px] shrink-0 border-r border-border lg:block">
        {rail}
      </aside>

      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent side="left" className="w-[310px] gap-0 p-0 sm:max-w-[310px]">
          <SheetHeader className="sr-only">
            <SheetTitle>Conversation history</SheetTitle>
            <SheetDescription>Open or manage a saved Ask HTML Docs conversation.</SheetDescription>
          </SheetHeader>
          {rail}
        </SheetContent>
      </Sheet>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between gap-3 border-b border-border bg-background px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Button
              variant="ghost"
              size="icon"
              className="size-9 lg:hidden"
              onClick={() => setHistoryOpen(true)}
              aria-label="Open conversation history"
            >
              <Menu className="size-4" />
            </Button>
            <div className="min-w-0">
              {headerEditing && activeThread ? (
                <form
                  className="flex max-w-md items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void renameThread(activeThread, headerTitle).then(() => setHeaderEditing(false))
                  }}
                >
                  <Input
                    autoFocus
                    value={headerTitle}
                    maxLength={80}
                    onChange={(event) => setHeaderTitle(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setHeaderEditing(false)
                    }}
                    className="h-8 min-w-0 text-sm font-semibold"
                    aria-label="Conversation title"
                  />
                  <Button size="icon" variant="ghost" className="size-8" type="submit" title="Save title">
                    <Check className="size-3.5" />
                  </Button>
                  <Button size="icon" variant="ghost" className="size-8" type="button" onClick={() => setHeaderEditing(false)} title="Cancel rename">
                    <X className="size-3.5" />
                  </Button>
                </form>
              ) : (
                <h1 className="truncate text-sm font-semibold">
                  {activeThread?.title ?? 'Ask HTML Docs'}
                </h1>
              )}
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Database className="size-3" />
                <span>{statusLabel}</span>
                <span aria-hidden>·</span>
                <span>indexed {relativeTime(status.lastIndexedAt)}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="outline" size="sm" className="hidden sm:inline-flex" onClick={startNew}>
              <Plus className="size-4" /> New chat
            </Button>
            {activeThread && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="size-9" aria-label="Conversation actions">
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onSelect={() => {
                      setHeaderTitle(activeThread.title)
                      setHeaderEditing(true)
                    }}
                  >
                    <Pencil /> Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => void deleteThread(activeThread)}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto scroll-smooth">
          {messages.length === 0 ? (
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-5 py-12 sm:px-8">
              <div className="flex size-10 items-center justify-center rounded-lg bg-foreground text-background">
                <Sparkles className="size-5" />
              </div>
              <h2 className="mt-6 font-serif text-3xl font-semibold tracking-[-0.025em] text-balance sm:text-4xl">
                Ask across everything you’ve written.
              </h2>
              <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
                HTML Docs searches your personal document index, answers from the matching passages, and links every claim back to its source.
              </p>
              <div className="mt-8 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      setQuestion(starter)
                      textareaRef.current?.focus()
                    }}
                    className="rounded-xl border border-border bg-card px-4 py-3 text-left text-sm leading-5 transition-colors hover:border-foreground/25 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                  >
                    {starter}
                  </button>
                ))}
              </div>
              <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-citron-wash px-2.5 py-1 font-semibold text-foreground">
                  <CheckCircle2 className="size-3" /> My HTML Docs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock3 className="size-3" /> Conversations save automatically
                </span>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
              <div className="space-y-9">
                {messages.map((message) => (
                  <article key={message.id} className={message.role === 'user' ? 'flex justify-end' : ''}>
                    {message.role === 'user' ? (
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-muted px-4 py-3 text-sm leading-6 text-foreground sm:max-w-[72%]">
                        {message.content}
                      </div>
                    ) : (
                      <div className="w-full">
                        <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
                          <span className="flex size-6 items-center justify-center rounded-md bg-foreground text-background">
                            <Sparkles className="size-3.5" />
                          </span>
                          HTML Docs
                        </div>
                        <CitedAnswer content={message.content} sources={message.sources} />
                        {message.mode === 'extractive' && (
                          <p className="mt-3 text-xs text-muted-foreground">
                            Showing matched passages because generated answers are temporarily unavailable.
                          </p>
                        )}
                        <SourceList sources={message.sources} />
                        <div className="mt-3 flex items-center gap-1" aria-label="Answer actions">
                          <Button variant="ghost" size="icon" className="size-8" onClick={() => void copyAnswer(message)} title="Copy answer">
                            {copiedId === message.id ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          </Button>
                          <Button
                            variant={message.feedback === 'helpful' ? 'secondary' : 'ghost'}
                            size="icon"
                            className="size-8"
                            onClick={() => void submitFeedback(message, 'helpful')}
                            title="Helpful answer"
                          >
                            <ThumbsUp className="size-3.5" />
                          </Button>
                          <Button
                            variant={message.feedback === 'not_helpful' ? 'secondary' : 'ghost'}
                            size="icon"
                            className="size-8"
                            onClick={() => void submitFeedback(message, 'not_helpful')}
                            title="Answer needs work"
                          >
                            <ThumbsDown className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}

                {asking && (
                  <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-live="polite">
                    <span className="flex size-7 items-center justify-center rounded-md bg-foreground text-background">
                      <Loader2 className="size-3.5 animate-spin" />
                    </span>
                    Searching your docs and checking the sources…
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-border bg-background px-4 pb-4 pt-3 sm:px-6 sm:pb-5">
          <form
            className="mx-auto max-w-3xl"
            onSubmit={(event) => {
              event.preventDefault()
              void ask()
            }}
          >
            <div className="rounded-xl border border-border bg-card p-2 shadow-sm focus-within:border-citron-mark focus-within:ring-2 focus-within:ring-citron-signal/30">
              <Textarea
                ref={textareaRef}
                value={question}
                maxLength={500}
                rows={1}
                disabled={asking}
                placeholder={messages.length ? 'Ask a follow-up…' : 'Ask anything across your HTML Docs…'}
                aria-label="Ask your HTML Docs"
                className="max-h-40 min-h-12 resize-none border-0 bg-transparent px-2 py-2 text-sm shadow-none focus-visible:ring-0"
                onChange={(event) => setQuestion(event.target.value)}
                onInput={(event) => {
                  event.currentTarget.style.height = 'auto'
                  event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 160)}px`
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    void ask()
                  }
                }}
              />
              <div className="flex items-center justify-between gap-3 px-1">
                <span className="text-[11px] text-muted-foreground">
                  Answers cite only documents you can access
                </span>
                <Button type="submit" size="icon" className="size-9" disabled={asking || question.trim().length < 2} aria-label="Send question">
                  {asking ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                </Button>
              </div>
            </div>
            <p className="mt-2 text-center text-[10px] text-muted-foreground">
              Check cited passages before relying on an answer.
            </p>
          </form>
        </div>
      </section>
    </div>
  )
}

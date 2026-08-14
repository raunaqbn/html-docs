'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  Check,
  FileText,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  listChatSessions,
  searchChatSessions,
  deleteChatSession,
  updateChatSessionTitle,
  type ChatSession,
} from '@/lib/actions/chat-sessions'

interface ChatSidebarProps {
  activeSessionId: string | null
  onSelectSession: (sessionId: string) => void
  onNewChat: () => void
  onActiveTitleChange?: (title: string | null) => void
  inSheet?: boolean
  /** Bumped by parent after session changes (create, rename, etc.) */
  refreshKey?: number
}

type SessionGroup = {
  label: string
  sessions: ChatSession[]
}

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
}

function groupSessions(sessions: ChatSession[]): SessionGroup[] {
  const today = startOfDay(new Date())
  const groups = new Map<string, ChatSession[]>()

  for (const session of sessions) {
    const updated = new Date(session.updated_at)
    const ageInDays = Math.max(0, Math.floor((today - startOfDay(updated)) / DAY_MS))
    const label =
      ageInDays === 0
        ? 'Today'
        : ageInDays === 1
          ? 'Yesterday'
          : ageInDays < 7
            ? 'Previous 7 days'
            : ageInDays < 30
              ? 'Previous 30 days'
              : updated.getFullYear() === new Date().getFullYear()
                ? updated.toLocaleDateString('en-US', { month: 'long' })
                : updated.getFullYear().toString()

    const existing = groups.get(label) ?? []
    existing.push(session)
    groups.set(label, existing)
  }

  return Array.from(groups, ([label, groupedSessions]) => ({
    label,
    sessions: groupedSessions,
  }))
}

function SidebarLoading() {
  return (
    <div className="space-y-5 px-3 py-4" aria-label="Loading conversations">
      {[0, 1, 2].map((group) => (
        <div key={group} className="space-y-2.5">
          <div className="h-2.5 w-16 animate-pulse rounded bg-muted" />
          {[0, 1].map((row) => (
            <div key={row} className="space-y-2 rounded-lg px-2 py-2.5">
              <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
              <div className="h-2.5 w-2/5 animate-pulse rounded bg-muted/70" />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

export function ChatSidebar({
  activeSessionId,
  onSelectSession,
  onNewChat,
  onActiveTitleChange,
  inSheet = false,
  refreshKey,
}: ChatSidebarProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [retryKey, setRetryKey] = useState(0)
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const [pendingActionId, setPendingActionId] = useState<string | null>(null)
  const requestVersion = useRef(0)
  const hasLoaded = useRef(false)

  useEffect(() => {
    const version = ++requestVersion.current
    const timer = window.setTimeout(
      () => {
        if (hasLoaded.current) setRefreshing(true)
        else setLoading(true)
        setLoadError(false)

        void (async () => {
          try {
            const data = query.trim()
              ? await searchChatSessions(query)
              : await listChatSessions()
            if (requestVersion.current !== version) return
            setSessions(data)
            hasLoaded.current = true
          } catch (error) {
            if (requestVersion.current !== version) return
            console.error('[chat-sidebar] load failed:', error)
            setLoadError(true)
          } finally {
            if (requestVersion.current === version) {
              setLoading(false)
              setRefreshing(false)
            }
          }
        })()
      },
      query ? 220 : 0,
    )

    return () => window.clearTimeout(timer)
  }, [query, refreshKey, retryKey])

  useEffect(() => {
    if (!activeSessionId) {
      onActiveTitleChange?.(null)
      return
    }
    const activeSession = sessions.find((session) => session.id === activeSessionId)
    if (activeSession) onActiveTitleChange?.(activeSession.title)
  }, [activeSessionId, onActiveTitleChange, sessions])

  const handleDelete = async (session: ChatSession) => {
    if (!window.confirm(`Delete “${session.title}”? This cannot be undone.`)) return
    setPendingActionId(session.id)
    try {
      await deleteChatSession(session.id)
      setSessions((current) => current.filter((item) => item.id !== session.id))
      if (activeSessionId === session.id) onNewChat()
      toast.success('Conversation deleted')
    } catch (error) {
      console.error('[chat-sidebar] delete failed:', error)
      toast.error('Could not delete that conversation. Please try again.')
    } finally {
      setPendingActionId(null)
    }
  }

  const beginRename = (session: ChatSession) => {
    setEditingId(session.id)
    setTitleDraft(session.title)
  }

  const saveRename = async (session: ChatSession) => {
    const cleanTitle = titleDraft.trim()
    if (!cleanTitle) return
    setPendingActionId(session.id)
    try {
      await updateChatSessionTitle(session.id, cleanTitle)
      setSessions((current) =>
        current.map((item) =>
          item.id === session.id ? { ...item, title: cleanTitle } : item,
        ),
      )
      if (activeSessionId === session.id) onActiveTitleChange?.(cleanTitle)
      setEditingId(null)
    } catch (error) {
      console.error('[chat-sidebar] rename failed:', error)
      toast.error('Could not rename that conversation. Please try again.')
    } finally {
      setPendingActionId(null)
    }
  }

  const normalizedQuery = query.trim().toLocaleLowerCase()
  const groupedSessions = groupSessions(sessions)

  return (
    <aside className="flex h-full flex-col border-r border-border bg-background">
      <div
        className={cn(
          'shrink-0 border-b border-border px-4 pb-4 pt-5',
          inSheet && 'pr-14',
        )}
      >
        <p className="eyebrow">Docsmith</p>
        <h2 className="mt-1 font-serif text-xl leading-tight">Conversations</h2>

        <button
          type="button"
          onClick={onNewChat}
          className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-foreground px-3 text-sm font-medium text-background transition-colors hover:bg-foreground/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2"
        >
          <Plus className="size-4" />
          New chat
        </button>

        <label className="mt-2.5 flex min-h-11 items-center gap-2 rounded-md border border-border bg-card px-3 text-muted-foreground shadow-sm transition-colors focus-within:border-citron-mark focus-within:ring-2 focus-within:ring-citron-signal/30">
          <span className="sr-only">Search chat history</span>
          <Search className="size-4 shrink-0" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search conversations"
            aria-label="Search chat history"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {refreshing && <Loader2 className="size-3.5 animate-spin" aria-label="Searching" />}
          {query && !refreshing && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="-mr-1 flex size-8 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              aria-label="Clear chat search"
            >
              <X className="size-3.5" />
            </button>
          )}
        </label>
      </div>

      <nav
        aria-label="Chat history"
        className="min-h-0 flex-1 overflow-y-auto px-2 pb-5"
      >
        {loading ? (
          <SidebarLoading />
        ) : loadError ? (
          <div className="mx-2 mt-6 rounded-lg bg-muted/60 px-4 py-5 text-center" role="alert">
            <p className="text-sm font-medium">Couldn’t load conversations</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => setRetryKey((value) => value + 1)}
              className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            >
              <RotateCcw className="size-3.5" />
              Try again
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-5 py-10 text-center" aria-live="polite">
            <MessageSquare className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-3 text-sm font-medium">
              {normalizedQuery ? 'No matching conversations' : 'Your chat history starts here'}
            </p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {normalizedQuery
                ? `Nothing matched “${query.trim()}”.`
                : 'Ask a question or create a document to begin.'}
            </p>
            {normalizedQuery && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="mt-3 text-xs font-medium underline decoration-border underline-offset-4 hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              >
                Clear search
              </button>
            )}
          </div>
        ) : (
          <div aria-live="polite">
            {groupedSessions.map((group) => (
              <section key={group.label} aria-labelledby={`chat-group-${group.label.replace(/\W+/g, '-').toLowerCase()}`}>
                <h3
                  id={`chat-group-${group.label.replace(/\W+/g, '-').toLowerCase()}`}
                  className="px-2 pb-1.5 pt-5 font-sans text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground"
                >
                  {group.label}
                </h3>
                <ul className="space-y-0.5">
                  {group.sessions.map((session) => {
                    const active = activeSessionId === session.id
                    const pending = pendingActionId === session.id

                    return (
                      <li
                        key={session.id}
                        className={cn(
                          'group relative flex min-h-12 items-stretch rounded-lg transition-colors',
                          active
                            ? 'bg-accent-soft text-foreground before:absolute before:inset-y-2 before:left-0 before:w-px before:bg-citron-mark'
                            : 'text-foreground/85 hover:bg-muted/70',
                        )}
                      >
                        {editingId === session.id ? (
                          <form
                            className="flex min-w-0 flex-1 items-center gap-1.5 p-1.5"
                            onSubmit={(event) => {
                              event.preventDefault()
                              void saveRename(session)
                            }}
                          >
                            <label className="min-w-0 flex-1">
                              <span className="sr-only">Conversation title</span>
                              <input
                                autoFocus
                                value={titleDraft}
                                maxLength={100}
                                onChange={(event) => setTitleDraft(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Escape') setEditingId(null)
                                }}
                                className="h-9 w-full rounded-md border border-citron-mark bg-background px-2.5 text-sm outline-none ring-2 ring-citron-signal/25"
                              />
                            </label>
                            <button
                              type="submit"
                              disabled={pending}
                              className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                              aria-label="Save conversation title"
                            >
                              {pending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                              aria-label="Cancel renaming"
                            >
                              <X className="size-4" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onSelectSession(session.id)}
                              aria-current={active ? 'page' : undefined}
                              title={session.title}
                              className="min-w-0 flex-1 rounded-lg px-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-citron-signal"
                            >
                              <span className="line-clamp-2 text-sm font-medium leading-[1.35]">
                                {session.title}
                              </span>
                              {(session.match_preview || session.document_id) && (
                                <span className="mt-1 flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
                                  {session.match_preview ? (
                                    <>
                                      <Search className="size-3 shrink-0" />
                                      <span className="line-clamp-2">{session.match_preview}</span>
                                    </>
                                  ) : (
                                    <>
                                      <FileText className="size-3" />
                                      Created document
                                    </>
                                  )}
                                </span>
                              )}
                            </button>

                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  disabled={pending}
                                  className="mr-0.5 flex size-11 shrink-0 self-center items-center justify-center rounded-md text-muted-foreground/75 transition-colors hover:bg-background/70 hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal data-[state=open]:bg-background/70 data-[state=open]:text-foreground"
                                  aria-label={`Actions for ${session.title}`}
                                >
                                  {pending ? (
                                    <Loader2 className="size-4 animate-spin" />
                                  ) : (
                                    <MoreHorizontal className="size-4" />
                                  )}
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-40">
                                <DropdownMenuItem onSelect={() => beginRename(session)}>
                                  <Pencil /> Rename
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => void handleDelete(session)}
                                >
                                  <Trash2 /> Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </nav>

      <div className="shrink-0 border-t border-border px-3 py-3">
        <Link
          href="/documents"
          className="flex min-h-10 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
        >
          <ArrowLeft className="size-4" />
          Back to library
        </Link>
      </div>
    </aside>
  )
}

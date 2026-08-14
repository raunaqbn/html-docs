'use client'

import { useEffect, useState, useCallback } from 'react'
import Link from 'next/link'
import { Check, FileText, MessageSquare, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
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
  inSheet?: boolean
  /** Bumped by parent after session changes (create, rename, etc.) */
  refreshKey?: number
}

export function ChatSidebar({
  activeSessionId,
  onSelectSession,
  onNewChat,
  inSheet = false,
  refreshKey,
}: ChatSidebarProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [titleDraft, setTitleDraft] = useState('')

  const load = useCallback(async (search = '') => {
    const data = search.trim()
      ? await searchChatSessions(search)
      : await listChatSessions()
    setSessions(data)
    setLoading(false)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => load(query), query ? 220 : 0)
    return () => window.clearTimeout(timer)
  }, [load, query, refreshKey])

  const handleDelete = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation()
    if (!window.confirm('Delete this chat? This cannot be undone.')) return
    await deleteChatSession(sessionId)
    setSessions((prev) => prev.filter((s) => s.id !== sessionId))
    if (activeSessionId === sessionId) {
      onNewChat()
    }
  }

  const beginRename = (e: React.MouseEvent, session: ChatSession) => {
    e.stopPropagation()
    setEditingId(session.id)
    setTitleDraft(session.title)
  }

  const saveRename = async (sessionId: string) => {
    const cleanTitle = titleDraft.trim()
    if (!cleanTitle) return
    await updateChatSessionTitle(sessionId, cleanTitle)
    setSessions((current) =>
      current.map((session) =>
        session.id === sessionId ? { ...session, title: cleanTitle } : session,
      ),
    )
    setEditingId(null)
  }

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - d.getTime()
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffDays === 0) {
      return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    }
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return d.toLocaleDateString('en-US', { weekday: 'short' })
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  }

  return (
    <div className="flex flex-col h-full bg-muted/30 border-r" style={{ borderColor: 'var(--border)' }}>
      {/* Header */}
      <div
        className={cn(
          'flex shrink-0 items-center justify-between border-b px-3 py-3',
          inSheet && 'pr-12',
        )}
        style={{ borderColor: 'var(--border)' }}
      >
        <span className="text-sm font-medium text-foreground">Docsmith</span>
        <button
          onClick={onNewChat}
          className="p-1.5 rounded-lg hover:bg-muted transition-colors cursor-pointer"
          title="New chat"
        >
          <Plus className="size-4 text-muted-foreground" />
        </button>
      </div>

      <div className="shrink-0 border-b border-border p-2">
        <label className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-muted-foreground focus-within:border-accent">
          <Search className="size-3.5 shrink-0" />
          <input
            value={query}
            onChange={(event) => {
              setLoading(true)
              setQuery(event.target.value)
            }}
            placeholder="Search chats"
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-0.5 hover:bg-muted"
              aria-label="Clear chat search"
            >
              <X className="size-3" />
            </button>
          )}
        </label>
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto py-1">
        {loading ? (
          <div className="px-3 py-8 text-center text-xs text-muted-foreground">
            Loading...
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-muted-foreground">
            No chats yet
          </div>
        ) : (
          sessions.map((session) => (
            <div
              key={session.id}
              className={cn(
                'group flex w-full items-start gap-1 px-2 py-1.5 text-left transition-colors',
                activeSessionId === session.id
                  ? 'bg-accent-soft text-foreground'
                  : 'text-foreground/80 hover:bg-muted/60',
              )}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectSession(session.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectSession(session.id)
                  }
                }}
                className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-1 py-1 text-left"
              >
                {session.document_id ? (
                  <FileText className="size-4 shrink-0 mt-0.5 text-muted-foreground" />
                ) : (
                  <MessageSquare className="size-4 shrink-0 mt-0.5 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  {editingId === session.id ? (
                    <input
                      autoFocus
                      value={titleDraft}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => setTitleDraft(event.target.value)}
                      onKeyDown={(event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') void saveRename(session.id)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                      className="w-full rounded border border-accent bg-background px-1.5 py-0.5 text-xs outline-none"
                    />
                  ) : (
                    <div className="truncate text-sm">{session.title}</div>
                  )}
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {formatDate(session.updated_at)}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center pt-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                {editingId === session.id ? (
                  <button
                    type="button"
                    onClick={() => void saveRename(session.id)}
                    className="rounded p-1 hover:bg-muted"
                    title="Save title"
                  >
                    <Check className="size-3 text-muted-foreground" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(event) => beginRename(event, session)}
                    className="rounded p-1 hover:bg-muted"
                    title="Rename chat"
                  >
                    <Pencil className="size-3 text-muted-foreground" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(event) => void handleDelete(event, session.id)}
                  className="rounded p-1 hover:bg-destructive/10"
                  title="Delete chat"
                >
                  <Trash2 className="size-3 text-muted-foreground hover:text-destructive" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="shrink-0 px-3 py-2 border-t" style={{ borderColor: 'var(--border)' }}>
        <Link
          href="/documents"
          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          &larr; Library
        </Link>
      </div>
    </div>
  )
}

'use client'

import { useEffect, useState, useCallback } from 'react'
import { Plus, MessageSquare, Trash2, FileText } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  listChatSessions,
  deleteChatSession,
  type ChatSession,
} from '@/lib/actions/chat-sessions'

interface ChatSidebarProps {
  activeSessionId: string | null
  onSelectSession: (sessionId: string) => void
  onNewChat: () => void
  /** Bumped by parent after session changes (create, rename, etc.) */
  refreshKey?: number
}

export function ChatSidebar({
  activeSessionId,
  onSelectSession,
  onNewChat,
  refreshKey,
}: ChatSidebarProps) {
  const [sessions, setSessions] = useState<ChatSession[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const data = await listChatSessions()
    setSessions(data)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load, refreshKey])

  const handleDelete = async (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation()
    await deleteChatSession(sessionId)
    setSessions((prev) => prev.filter((s) => s.id !== sessionId))
    if (activeSessionId === sessionId) {
      onNewChat()
    }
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
      <div className="shrink-0 px-3 py-3 flex items-center justify-between border-b" style={{ borderColor: 'var(--border)' }}>
        <span className="text-sm font-medium text-foreground">Chats</span>
        <button
          onClick={onNewChat}
          className="p-1.5 rounded-lg hover:bg-muted transition-colors cursor-pointer"
          title="New chat"
        >
          <Plus className="size-4 text-muted-foreground" />
        </button>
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
            <button
              key={session.id}
              onClick={() => onSelectSession(session.id)}
              className={cn(
                'group w-full flex items-start gap-2 px-3 py-2.5 text-left transition-colors cursor-pointer',
                activeSessionId === session.id
                  ? 'bg-accent-soft text-foreground'
                  : 'text-foreground/80 hover:bg-muted/60',
              )}
            >
              {session.document_id ? (
                <FileText className="size-4 shrink-0 mt-0.5 text-muted-foreground" />
              ) : (
                <MessageSquare className="size-4 shrink-0 mt-0.5 text-muted-foreground" />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm truncate">
                  {session.title}
                </div>
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  {formatDate(session.updated_at)}
                </div>
              </div>
              <button
                onClick={(e) => handleDelete(e, session.id)}
                className="shrink-0 p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-destructive/10 transition-all cursor-pointer"
                title="Delete chat"
              >
                <Trash2 className="size-3 text-muted-foreground hover:text-destructive" />
              </button>
            </button>
          ))
        )}
      </div>

      {/* Footer */}
      <div className="shrink-0 px-3 py-2 border-t" style={{ borderColor: 'var(--border)' }}>
        <a
          href="/documents"
          className="text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          &larr; Library
        </a>
      </div>
    </div>
  )
}

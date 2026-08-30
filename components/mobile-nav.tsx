'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, FileText, PenLine, Newspaper, Code, FolderOpen, ArrowRightLeft, Tag, Presentation, LogIn, MessageSquare, Sparkles, BookOpen, Users, CircleHelp, PlugZap } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from '@/components/ui/sheet'
import { useAuth } from '@/lib/auth-context'
import { listChatSessions, type ChatSession } from '@/lib/actions/chat-sessions'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

const NAV_ITEMS = [
  { href: '/documents', label: 'My documents', icon: FolderOpen },
  { href: '/chat', label: 'Docsmith — ask or create', icon: Sparkles },
  { href: '/create', label: 'Create', icon: PenLine },
  { href: '/convert', label: 'Convert', icon: ArrowRightLeft },
  { href: '/slides', label: 'Slides', icon: Presentation },
  { href: '/artifacts', label: 'Artifacts', icon: Newspaper },
  { href: '/plugins', label: 'Plugins', icon: PlugZap },
  { href: '/blog', label: 'Blog', icon: BookOpen },
  { href: '/customers', label: 'Customer stories', icon: Users },
  { href: '/faq', label: 'FAQ', icon: CircleHelp },
  { href: '/developers', label: 'Developers', icon: Code },
  { href: '/pricing', label: 'Pricing', icon: Tag },
]

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const { user, loading } = useAuth()
  const [recentChats, setRecentChats] = useState<ChatSession[]>([])
  const [chatsLoading, setChatsLoading] = useState(false)

  // Load recent chats when the sheet opens and user is authenticated
  useEffect(() => {
    let cancelled = false

    async function loadRecentChats() {
      setChatsLoading(true)
      try {
        const sessions = await listChatSessions(10)
        if (cancelled) return
        setRecentChats(sessions)
      } catch {
        if (!cancelled) setRecentChats([])
      } finally {
        if (!cancelled) {
          setChatsLoading(false)
        }
      }
    }

    if (open && user) {
      void loadRecentChats()
    }

    return () => {
      cancelled = true
    }
  }, [open, user])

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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          className="sm:hidden flex items-center justify-center h-8 w-8 rounded-md hover:bg-accent/10 transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5 text-accent" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="w-64 p-0">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="flex items-center px-4 py-3 border-b" style={{ borderColor: 'var(--border)' }}>
          <HtmlDocsLogo href="/" size="sm" onClick={() => setOpen(false)} />
        </div>
        <nav className="flex flex-col py-2">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || (href !== '/' && pathname?.startsWith(href))
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-foreground bg-accent-soft'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            )
          })}
        </nav>

        {/* Recents — recent chat history */}
        {user && (
          <div className="border-t px-4 py-3 flex-1 overflow-y-auto" style={{ borderColor: 'var(--border)' }}>
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide mb-2">Recents</p>
            {chatsLoading ? (
              <p className="text-xs text-muted-foreground py-2">Loading…</p>
            ) : recentChats.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">No chats yet</p>
            ) : (
              <div className="flex flex-col gap-0.5">
                {recentChats.map((session) => (
                  <Link
                    key={session.id}
                    href={`/chat?session=${session.id}`}
                    onClick={() => setOpen(false)}
                    className="flex items-center gap-2 rounded-md px-2 py-2 text-sm text-foreground/80 hover:bg-muted transition-colors"
                  >
                    {session.document_id ? (
                      <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="flex-1 truncate">{session.title}</span>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {formatDate(session.updated_at)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sign in / Sign up — only shown when not authenticated */}
        {!loading && !user && (
          <div className="border-t px-4 py-4 mt-auto flex flex-col gap-2" style={{ borderColor: 'var(--border)' }}>
            <Link
              href="/auth/login"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg text-foreground hover:bg-muted transition-colors"
            >
              <LogIn className="h-4 w-4" />
              Sign in
            </Link>
            <Link
              href="/auth/sign-up"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-deep transition-colors"
            >
              Sign up
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}

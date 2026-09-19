'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bell, Check, X, UserPlus, UserX, Loader2, AtSign, Reply } from 'lucide-react'
import { toast } from 'sonner'
import {
  getNotificationInbox,
  markNotificationsRead,
  approveAccessRequest,
  denyAccessRequest,
} from '@/lib/actions/access-requests'
import type { Notification } from '@/lib/types'

/**
 * Notification bell — shows unread count badge, opens a dropdown
 * with notification cards. Access request notifications have inline
 * Approve/Deny buttons.
 */
export function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false)
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [isLoading, setIsLoading] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const refreshVersion = useRef(0)

  const refresh = useCallback(async () => {
    const version = ++refreshVersion.current
    try {
      const { notifications: data, unreadCount: count } = await getNotificationInbox(20)
      if (version !== refreshVersion.current) return
      setNotifications(data)
      setUnreadCount(count)
    } catch {
      // Preserve the current inbox when a background refresh fails.
    } finally {
      if (version === refreshVersion.current) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    const update = () => {
      if (document.visibilityState !== 'hidden') void refresh()
    }
    update()
    const interval = setInterval(update, 30_000)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', update)
    window.addEventListener('notifications-changed', update)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', update)
      window.removeEventListener('notifications-changed', update)
    }
  }, [refresh])

  // Click outside to close
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [isOpen])

  const removeNotifications = useCallback((ids?: string[]) => {
    ++refreshVersion.current // Ignore reads that started before this mutation.
    setIsLoading(false)
    setNotifications((prev) => ids ? prev.filter((n) => !ids.includes(n.id)) : [])
    setUnreadCount((count) => ids ? Math.max(0, count - ids.length) : 0)
    window.dispatchEvent(new Event('notifications-changed'))
  }, [])

  const handleDismiss = useCallback(async (notificationId?: string) => {
    try {
      const ids = notificationId ? [notificationId] : undefined
      await markNotificationsRead(ids)
      removeNotifications(ids)
    } catch {
      toast.error('Could not dismiss notifications. Please try again.')
    }
  }, [removeNotifications])

  const handleApprove = useCallback(async (requestId: string, notificationId: string) => {
    const result = await approveAccessRequest(requestId)
    if (result.ok) {
      toast.success('Access approved')
      await handleDismiss(notificationId)
    } else {
      toast.error(result.error)
    }
  }, [handleDismiss])

  const handleDeny = useCallback(async (requestId: string, notificationId: string) => {
    const result = await denyAccessRequest(requestId)
    if (result.ok) {
      toast.success('Access request denied')
      await handleDismiss(notificationId)
    } else {
      toast.error(result.error)
    }
  }, [handleDismiss])

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => {
          const nextOpen = !isOpen
          if (nextOpen) {
            setIsLoading(true)
            void refresh()
          }
          setIsOpen(nextOpen)
        }}
        className="relative flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
        title="Notifications — comments, replies, mentions, and access requests on your documents"
        aria-label="Notifications — comments, replies, mentions, and access requests on your documents"
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full z-[9999] mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card shadow-xl"
          style={{ borderColor: 'var(--border)' }}
        >
          {/* Header */}
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Notifications</h3>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Comments, replies, and access requests on your documents.
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  onClick={() => void handleDismiss()}
                  className="rounded px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors"
                >
                  Mark all read
                </button>
              )}
                <button
                  onClick={() => setIsOpen(false)}
                  className="flex size-11 items-center justify-center rounded text-muted-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                  aria-label="Close notifications"
                >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Notification list */}
          <div className="max-h-96 overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                No notifications
              </div>
            ) : (
              notifications.map((n) => (
                <NotificationCard
                  key={n.id}
                  notification={n}
                  onApprove={handleApprove}
                  onDeny={handleDeny}
                  onDismiss={handleDismiss}
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function NotificationCard({
  notification: n,
  onApprove,
  onDeny,
  onDismiss,
}: {
  notification: Notification
  onApprove: (requestId: string, notificationId: string) => void
  onDeny: (requestId: string, notificationId: string) => void
  onDismiss: (notificationId: string) => Promise<void>
}) {
  const [acting, setActing] = useState(false)
  const isAccessRequest = n.type === 'access_request'
  const requesterId = (n.metadata as Record<string, unknown> | null)?.requester_id as string | undefined
  const isResolved = n.type === 'access_request_resolved' || n.body?.includes('— Approved') || n.body?.includes('— Denied')

  const timeAgo = getTimeAgo(n.created_at)

  return (
    <div
      className={`border-b px-4 py-3 transition-colors ${
        n.read ? 'bg-card' : 'bg-accent/5'
      }`}
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="flex items-start gap-3">
        <div className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full ${
          n.type === 'access_request' ? 'bg-amber-100 text-amber-600'
          : n.type === 'access_granted' ? 'bg-emerald-100 text-emerald-600'
          : n.type === 'access_denied' ? 'bg-red-100 text-red-600'
          : n.type === 'comment_mention' ? 'bg-accent/10 text-accent'
          : n.type === 'comment_reply' ? 'bg-sky-100 text-sky-600'
          : 'bg-muted text-muted-foreground'
        }`}>
          {n.type === 'access_request' ? <UserPlus className="size-4" />
          : n.type === 'access_granted' ? <Check className="size-4" />
          : n.type === 'access_denied' ? <UserX className="size-4" />
          : n.type === 'comment_mention' ? <AtSign className="size-4" />
          : n.type === 'comment_reply' ? <Reply className="size-4" />
          : <Bell className="size-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">{n.title}</p>
          {n.body && (
            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
              {n.body}
            </p>
          )}
          <p className="text-[10px] text-muted-foreground mt-1">{timeAgo}</p>

          {/* Comment mentions/replies link straight to the document. */}
          {(n.type === 'comment_mention' || n.type === 'comment_reply') && n.href && (
            <Link
              href={n.href}
              onClick={() => void onDismiss(n.id)}
              className="mt-1.5 inline-block text-xs font-medium text-accent hover:text-accent-deep hover:underline"
            >
              View comment →
            </Link>
          )}

          {/* Inline approve/deny for access requests */}
          {isAccessRequest && !isResolved && (
            <div className="flex items-center gap-2 mt-2">
              <button
                onClick={async () => {
                  setActing(true)
                  try {
                    const { getAccessRequests } = await import('@/lib/actions/access-requests')
                    const docId = (n.metadata as Record<string, unknown>)?.document_id as string
                    const requests = await getAccessRequests(docId)
                    const match = requests.find((r) => r.requester_id === requesterId)
                    if (match) {
                      await onApprove(match.id, n.id)
                    } else {
                      toast.error('Access request not found — it may have already been resolved.')
                    }
                  } catch (e) {
                    console.error('[notification] approve error:', e)
                    toast.error('Something went wrong. Please try again.')
                  } finally {
                    setActing(false)
                  }
                }}
                disabled={acting}
                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
              >
                {acting ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                Approve
              </button>
              <button
                onClick={async () => {
                  setActing(true)
                  try {
                    const { getAccessRequests } = await import('@/lib/actions/access-requests')
                    const docId = (n.metadata as Record<string, unknown>)?.document_id as string
                    const requests = await getAccessRequests(docId)
                    const match = requests.find((r) => r.requester_id === requesterId)
                    if (match) {
                      await onDeny(match.id, n.id)
                    } else {
                      toast.error('Access request not found — it may have already been resolved.')
                    }
                  } catch (e) {
                    console.error('[notification] deny error:', e)
                    toast.error('Something went wrong. Please try again.')
                  } finally {
                    setActing(false)
                  }
                }}
                disabled={acting}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-muted/60 disabled:opacity-50"
                style={{ borderColor: 'var(--border)' }}
              >
                <X className="size-3" />
                Deny
              </button>
            </div>
          )}

          {/* Link to document */}
          {n.href && !isAccessRequest && n.type !== 'comment_mention' && n.type !== 'comment_reply' && (
            <Link
              href={n.href}
              onClick={() => void onDismiss(n.id)}
              className="mt-1.5 inline-block text-xs text-accent hover:underline"
            >
              Open document →
            </Link>
          )}
        </div>
        <button
          onClick={() => void onDismiss(n.id)}
          className="flex size-8 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted/60"
          aria-label={`Dismiss notification: ${n.title}`}
          title="Dismiss notification"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

function getTimeAgo(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const seconds = Math.floor((now - then) / 1000)
  if (seconds < 60) return 'Just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(dateStr).toLocaleDateString()
}

'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { MessageSquare, X, Check, MoreHorizontal, Pencil, Reply, Trash2, Send } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
// Using a plain div with overflow-y-auto instead of Radix ScrollArea
// because ScrollArea needs explicit pixel heights to scroll, and this
// panel uses flexbox-based height constraints.
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { 
  getDocumentComments, 
  createComment,
  updateComment,
  deleteComment,
  toggleCommentResolved,
  type Comment 
} from '@/lib/actions/comments'

interface CommentPanelProps {
  documentId: string
  activeRegion: string | null
  activeCommentId?: string | null
  /** Pre-fetched comments from the parent. When provided the panel renders
   *  immediately without a loading spinner — the parent already fetched on
   *  page mount so there is no need to re-fetch on panel open. */
  initialComments?: Comment[]
  onClose: () => void
  // Called whenever the panel mutates the comment set (create/update/delete/
  // resolve) so the parent can refresh `commentHighlights` and prevent
  // orphaned <mark>s from sticking around in the document.
  onCommentsChange?: () => void
  // Bumped by the parent on any comment data change (originator's own
  // mutation, or a Realtime event for a remote change). Used as a
  // useEffect dep so the panel re-fetches without us having to lift all
  // comment state up. Default 0 means "never bumped"; the panel still
  // does its own initial fetch on mount.
  refreshKey?: number
  /** Called when the user clicks a comment card, so the parent can scroll the document to the highlight. */
  onCommentCardClick?: (commentId: string) => void
}

// Comment Card Component - Google Docs style
function CommentCard({
  comment,
  documentId,
  isActive,
  onUpdate,
  onClick,
}: {
  comment: Comment
  documentId: string
  isActive: boolean
  onUpdate: () => void
  onClick?: () => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(comment.content)
  const [replyContent, setReplyContent] = useState('')
  const [showReplyInput, setShowReplyInput] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

  // Scroll into view when active
  useEffect(() => {
    if (isActive && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [isActive])

  const handleEdit = async () => {
    if (!editContent.trim()) return
    setIsLoading(true)
    await updateComment(comment.id, editContent)
    setIsEditing(false)
    setIsLoading(false)
    onUpdate()
  }

  const handleDelete = async () => {
    setIsLoading(true)
    await deleteComment(comment.id)
    setIsLoading(false)
    onUpdate()
  }

  const handleReply = async () => {
    if (!replyContent.trim()) return
    setIsLoading(true)
    const result = await createComment(documentId, comment.region_key, replyContent, comment.id)
    setIsLoading(false)
    if (!result.ok) {
      toast.error(`Couldn't post reply: ${result.error}`)
      return
    }
    setReplyContent('')
    setShowReplyInput(false)
    onUpdate()
  }

  const handleResolve = async () => {
    setIsLoading(true)
    await toggleCommentResolved(comment.id)
    setIsLoading(false)
    onUpdate()
  }

  // Get initials and color for avatar
  const getAvatarColor = (name: string) => {
    const colors = [
      'bg-blue-500', 'bg-green-500', 'bg-purple-500', 
      'bg-orange-500', 'bg-pink-500', 'bg-teal-500'
    ]
    const index = name.charCodeAt(0) % colors.length
    return colors[index]
  }

  return (
    <div
      ref={cardRef}
      data-comment-id={comment.id}
      onClick={() => onClick?.()}
      className={cn(
        'rounded-lg border bg-card shadow-sm transition-all duration-200 cursor-pointer',
        isActive
          ? 'border-blue-500 ring-2 ring-blue-500/20 shadow-md'
          : 'border-border hover:shadow-md',
        comment.resolved && 'opacity-60'
      )}
    >
      {/* Main comment */}
      <div className="p-4">
        {/* Header with avatar, name, date, and actions */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={cn(
              'flex h-8 w-8 items-center justify-center rounded-full text-white text-sm font-medium shrink-0',
              getAvatarColor(comment.author_name)
            )}>
              {comment.author_name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-medium text-foreground">{comment.author_name}</p>
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleResolve}
              disabled={isLoading}
              className={cn(
                'h-8 w-8',
                comment.resolved ? 'text-green-600' : 'text-muted-foreground hover:text-foreground'
              )}
              title={comment.resolved ? 'Mark as unresolved' : 'Mark as resolved'}
            >
              <Check className="size-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setIsEditing(true)}>
                  <Pencil className="size-4" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleDelete} className="text-destructive">
                  <Trash2 className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Selected text highlight */}
        {comment.selected_text && !isEditing && (
          <div className="mt-3 -mx-1">
            <div className="bg-yellow-100 dark:bg-yellow-900/30 px-3 py-2 rounded border-l-4 border-yellow-400">
              <p className="text-sm italic text-foreground/80 line-clamp-3">
                &ldquo;{comment.selected_text}&rdquo;
              </p>
            </div>
          </div>
        )}

        {/* Comment content */}
        {isEditing ? (
          <div className="mt-3 space-y-2">
            <Textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="min-h-20 text-sm"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleEdit} disabled={isLoading}>
                Save
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setIsEditing(false)
                  setEditContent(comment.content)
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-sm text-foreground whitespace-pre-wrap">{comment.content}</p>
        )}
      </div>

      {/* Replies */}
      {comment.replies && comment.replies.length > 0 && (
        <div className="border-t border-border">
          {comment.replies.map((reply) => (
            <ReplyItem 
              key={reply.id} 
              reply={reply} 
              onUpdate={onUpdate}
            />
          ))}
        </div>
      )}

      {/* Reply input */}
      {(showReplyInput || isActive) && (
        <div className="border-t border-border p-3">
          <div className="flex items-start gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-200 text-gray-600 text-xs font-medium shrink-0">
              U
            </div>
            <div className="flex-1 relative">
              <input
                type="text"
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleReply()
                  }
                }}
                placeholder="Reply or add others with @"
                className="w-full text-sm border border-border rounded-full px-4 py-2 pr-10 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {replyContent.trim() && (
                <button
                  onClick={handleReply}
                  disabled={isLoading}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-blue-500 hover:text-blue-600 disabled:opacity-50"
                >
                  <Send className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Show reply button when not active and no reply input shown */}
      {!showReplyInput && !isActive && (
        <div className="border-t border-border px-4 py-2">
          <button
            onClick={() => setShowReplyInput(true)}
            className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
          >
            <Reply className="size-3" />
            Reply
          </button>
        </div>
      )}
    </div>
  )
}

// Reply item component
function ReplyItem({ 
  reply, 
  onUpdate 
}: { 
  reply: Comment
  onUpdate: () => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(reply.content)
  const [isLoading, setIsLoading] = useState(false)

  const handleEdit = async () => {
    if (!editContent.trim()) return
    setIsLoading(true)
    await updateComment(reply.id, editContent)
    setIsEditing(false)
    setIsLoading(false)
    onUpdate()
  }

  const handleDelete = async () => {
    setIsLoading(true)
    await deleteComment(reply.id)
    setIsLoading(false)
    onUpdate()
  }

  const getAvatarColor = (name: string) => {
    const colors = [
      'bg-blue-500', 'bg-green-500', 'bg-purple-500', 
      'bg-orange-500', 'bg-pink-500', 'bg-teal-500'
    ]
    const index = name.charCodeAt(0) % colors.length
    return colors[index]
  }

  return (
    <div className="px-4 py-3 hover:bg-muted/50">
      <div className="flex items-start gap-3">
        <div className={cn(
          'flex h-7 w-7 items-center justify-center rounded-full text-white text-xs font-medium shrink-0',
          getAvatarColor(reply.author_name)
        )}>
          {reply.author_name.slice(0, 2).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">{reply.author_name}</p>
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-6 w-6 opacity-0 group-hover:opacity-100 hover:opacity-100">
                  <MoreHorizontal className="size-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setIsEditing(true)}>
                  <Pencil className="size-4" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleDelete} className="text-destructive">
                  <Trash2 className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {isEditing ? (
            <div className="mt-2 space-y-2">
              <Textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="min-h-16 text-sm"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={handleEdit} disabled={isLoading}>
                  Save
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setIsEditing(false)
                    setEditContent(reply.content)
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-foreground mt-1">{reply.content}</p>
          )}
        </div>
      </div>
    </div>
  )
}

export function CommentPanel({ documentId, activeRegion, activeCommentId, initialComments, onClose, onCommentsChange, refreshKey = 0, onCommentCardClick }: CommentPanelProps) {
  const [comments, setComments] = useState<Comment[]>(initialComments ?? [])
  const [isLoading, setIsLoading] = useState(!initialComments)
  const [activeTab, setActiveTab] = useState<'region' | 'all'>('all')
  const [newComment, setNewComment] = useState('')
  const [isAddingComment, setIsAddingComment] = useState(false)

  const fetchComments = useCallback(async () => {
    setIsLoading(true)
    const data = await getDocumentComments(documentId)
    setComments(data)
    setIsLoading(false)
  }, [documentId])

  // Refresh local list AND let the parent re-derive highlights / region badges
  // from the same fresh data. Used as the `onUpdate` callback for every card.
  const refreshAfterChange = useCallback(async () => {
    await fetchComments()
    onCommentsChange?.()
  }, [fetchComments, onCommentsChange])

  // Re-fetch whenever the parent bumps refreshKey (after a mutation or a
  // Realtime event). If initialComments was provided we skip the fetch on
  // mount (refreshKey = 0) because the parent already has fresh data.
  // When refreshKey > 0 we always re-fetch regardless.
  const initializedRef = useRef(false)
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      // Skip the very first run if the parent supplied initial data —
      // we're already showing the right comments.
      if (initialComments) return
    }
    fetchComments()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  // Switch to "all" tab when a comment is clicked from the document
  useEffect(() => {
    if (activeCommentId) {
      setActiveTab('all')
    }
  }, [activeCommentId])

  // Get root comments (no parent)
  const rootComments = comments.filter(c => !c.parent_id)
  
  // Filter by region if needed
  const displayedComments = activeTab === 'region' && activeRegion
    ? rootComments.filter(c => c.region_key === activeRegion)
    : rootComments

  // Sort: active comment first, then by date (newest first)
  const sortedComments = [...displayedComments].sort((a, b) => {
    if (activeCommentId) {
      if (a.id === activeCommentId) return -1
      if (b.id === activeCommentId) return 1
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })

  const handleAddComment = async () => {
    if (!newComment.trim() || !activeRegion) return
    setIsAddingComment(true)
    const result = await createComment(documentId, activeRegion, newComment)
    setIsAddingComment(false)
    if (!result.ok) {
      toast.error(`Couldn't add comment: ${result.error}`)
      return
    }
    setNewComment('')
    refreshAfterChange()
  }

  const totalCount = rootComments.length
  const regionCount = activeRegion 
    ? rootComments.filter(c => c.region_key === activeRegion).length 
    : 0

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-5 text-muted-foreground" />
          <h2 className="font-medium">Comments</h2>
        </div>
        <button
          onClick={onClose}
          className="size-8 rounded-lg hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="size-4 text-muted-foreground" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 px-4 py-2 border-b border-border shrink-0">
        <button
          onClick={() => setActiveTab('region')}
          className={cn(
            'px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
            activeTab === 'region'
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          This Region {activeRegion && `(${regionCount})`}
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={cn(
            'px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
            activeTab === 'all'
              ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          All ({totalCount})
        </button>
      </div>

      {/* Comments list */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-4 space-y-3">
          {isLoading ? (
            <div className="text-center py-12">
              <p className="text-sm text-muted-foreground">Loading comments...</p>
            </div>
          ) : sortedComments.length === 0 ? (
            <div className="text-center py-12">
              <MessageSquare className="size-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {activeTab === 'region' && activeRegion
                  ? 'No comments on this region yet'
                  : 'No comments on this document yet'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Select text and right-click to add a comment
              </p>
            </div>
          ) : (
            sortedComments.map((comment) => (
              <CommentCard
                key={comment.id}
                comment={comment}
                documentId={documentId}
                isActive={comment.id === activeCommentId}
                onUpdate={refreshAfterChange}
                onClick={() => onCommentCardClick?.(comment.id)}
              />
            ))
          )}
        </div>
      </div>

      {/* Add comment input at bottom (for region tab) */}
      {activeTab === 'region' && activeRegion && (
        <div className="border-t border-border p-4 shrink-0">
          <div className="flex items-start gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-600 text-white text-sm font-medium shrink-0">
              U
            </div>
            <div className="flex-1">
              <Textarea
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                className="min-h-20 text-sm resize-none"
              />
              <div className="flex justify-end mt-2">
                <Button
                  size="sm"
                  onClick={handleAddComment}
                  disabled={isAddingComment || !newComment.trim()}
                >
                  Comment
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

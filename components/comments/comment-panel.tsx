'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { toast } from 'sonner'
import {
  MessageSquare,
  X,
  Check,
  MoreHorizontal,
  Pencil,
  Reply,
  Trash2,
  Send,
  CheckCircle2,
  Sparkles,
  ClipboardCopy,
  Loader2,
  Wand2,
} from 'lucide-react'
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
import { renderChatMarkdown } from '@/lib/chat-markdown'
import {
  getDocumentComments,
  createComment,
  updateComment,
  deleteComment,
  toggleCommentResolved,
  type Comment,
} from '@/lib/actions/comments'
import {
  answerCommentsWithAI,
  deleteAiReply,
  refineRegionWithComment,
} from '@/lib/actions/comment-ai'
import { getDocumentMarkdown } from '@/lib/ai/document-context'

const DOCSMITH_NAME = 'Docsmith'

// True for replies authored by the AI: NULL author_id (admin
// inserted the row) AND the reserved name. Don't simplify to a
// name-only check — a future user could in theory type "Docsmith"
// and we don't want to special-case theirs.
function isDocsmithReply(c: Comment): boolean {
  return c.author_id === null && c.author_name === DOCSMITH_NAME
}

interface CommentPanelProps {
  documentId: string
  /** Used by the AI features to label the document context sent to
   *  the LLM. Required for the new "Answer with AI" / "Answer all"
   *  buttons; not needed for any pre-AI rendering path. */
  documentTitle: string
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
  /** Current region content map — needed for AI revision in focus mode. */
  regionsMap?: Record<string, string>
  /** Called when the user accepts an AI revision to a region. */
  onApplyRevision?: (regionKey: string, newContent: string) => void
}

// Comment Card Component - Google Docs style
function CommentCard({
  comment,
  documentId,
  isActive,
  onUpdate,
  onClick,
  getMarkdown,
  focusMode = false,
  regionContent,
  onApplyRevision,
}: {
  comment: Comment
  documentId: string
  isActive: boolean
  onUpdate: () => void
  onClick?: () => void
  /** Resolves the document's markdown context for AI features.
   *  Cached at the panel level so multiple cards share one fetch. */
  getMarkdown: () => Promise<string>
  focusMode?: boolean
  regionContent?: string
  onApplyRevision?: (regionKey: string, newContent: string) => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(comment.content)
  const [replyContent, setReplyContent] = useState('')
  const [showReplyInput, setShowReplyInput] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isAnswering, setIsAnswering] = useState(false)
  const [isRevising, setIsRevising] = useState(false)
  const [revision, setRevision] = useState<{ original: string; revised: string } | null>(null)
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

  const handleAnswerWithAi = async () => {
    setIsAnswering(true)
    try {
      const markdown = await getMarkdown()
      if (!markdown) {
        toast.error('Could not load document context for AI.')
        return
      }
      const result = await answerCommentsWithAI(documentId, [comment.id], markdown)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      onUpdate()
    } catch (e) {
      console.error('[comment-panel] answer with AI failed:', e)
      toast.error('AI answer failed — please try again.')
    } finally {
      setIsAnswering(false)
    }
  }

  // Pure-client copy of doc context + comment for pasting into an
  // external AI (ChatGPT, Claude). No server roundtrip.
  const handleCopyContext = async () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      toast.error('Clipboard not available.')
      return
    }
    try {
      const markdown = await getMarkdown()
      const blob = [
        'Below is a document and a reviewer comment about a section of it.',
        'Please answer the reviewer\'s question using the document for context.',
        '',
        comment.selected_text
          ? `### Selected text the comment is on:\n"${comment.selected_text}"`
          : null,
        `### Reviewer (${comment.author_name}):\n${comment.content}`,
        '',
        '### Document:',
        markdown || '(empty)',
      ]
        .filter(Boolean)
        .join('\n\n')
      await navigator.clipboard.writeText(blob)
      toast.success('Copied — paste into ChatGPT or Claude.')
    } catch (e) {
      console.error('[comment-panel] copy context failed:', e)
      toast.error('Copy failed — please try again.')
    }
  }

  const handleRevise = async () => {
    if (!regionContent || isRevising) return
    setIsRevising(true)
    try {
      const markdown = await getMarkdown()
      const result = await refineRegionWithComment(
        documentId,
        comment.region_key,
        regionContent,
        comment.content,
        markdown,
      )
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setRevision({ original: regionContent, revised: result.content })
    } catch (e) {
      console.error('[comment-panel] revise failed:', e)
      toast.error('Revision failed — please try again.')
    } finally {
      setIsRevising(false)
    }
  }

  const handleAcceptRevision = async () => {
    if (!revision) return
    onApplyRevision?.(comment.region_key, revision.revised)
    setRevision(null)
    await toggleCommentResolved(comment.id)
    onUpdate()
    toast.success('Revision applied and comment resolved.')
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
            {!focusMode && !comment.resolved && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleAnswerWithAi}
                disabled={isAnswering || isLoading}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Answer with Docsmith"
              >
                {isAnswering ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
              </Button>
            )}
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
                {!focusMode && (
                  <DropdownMenuItem onClick={handleCopyContext}>
                    <ClipboardCopy className="size-4" />
                    Copy context for ChatGPT/Claude
                  </DropdownMenuItem>
                )}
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
          // Render markdown — bold/italic, lists, code, links, line
          // breaks. Same renderer as the Docsmith chat, so AI replies
          // (which emit markdown) and human comments format alike.
          <div className="mt-3 text-sm text-foreground [&>*:first-child]:mt-0">
            {renderChatMarkdown(comment.content)}
          </div>
        )}

        {/* Focus mode: Revise action */}
        {focusMode && !comment.resolved && !revision && (
          <div className="mt-3">
            <button
              onClick={handleRevise}
              disabled={isRevising || !regionContent}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-accent/10 text-accent hover:bg-accent/20 transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-medium"
            >
              {isRevising ? (
                <><Loader2 className="size-3 animate-spin" />Revising...</>
              ) : (
                <><Wand2 className="size-3" />Revise this section</>
              )}
            </button>
          </div>
        )}

        {/* Revision diff comparison */}
        {revision && (
          <div className="mt-4 space-y-3">
            <div className="space-y-2">
              <div className="space-y-1">
                <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Original</p>
                <div
                  className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground max-h-[120px] overflow-y-auto"
                  style={{ borderColor: 'var(--border)' }}
                  dangerouslySetInnerHTML={{ __html: revision.original }}
                />
              </div>
              <div className="space-y-1">
                <p className="text-[10px] font-medium text-accent uppercase tracking-wider flex items-center gap-1">
                  <Wand2 className="size-2.5" />
                  Revised
                </p>
                <div
                  className="rounded-md border-2 border-accent/30 bg-accent/5 p-3 text-xs leading-relaxed text-foreground max-h-[120px] overflow-y-auto"
                  dangerouslySetInnerHTML={{ __html: revision.revised }}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleAcceptRevision}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors font-medium"
              >
                <Check className="size-3" />
                Apply revision
              </button>
              <button
                onClick={() => setRevision(null)}
                className="text-xs px-3 py-1.5 rounded-md border border-border text-muted-foreground hover:text-foreground transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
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
              isDocsmith={isDocsmithReply(reply)}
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
              <textarea
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                onKeyDown={(e) => {
                  // Enter submits; Shift+Enter inserts a newline so a
                  // reply can be multi-line / use markdown lists.
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleReply()
                  }
                }}
                rows={1}
                placeholder="Reply…  **bold**, *italic*, - lists, `code` supported"
                className="w-full resize-none text-sm border border-border rounded-2xl px-4 py-2 pr-10 min-h-[2.5rem] max-h-40 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
              {replyContent.trim() && (
                <button
                  onClick={handleReply}
                  disabled={isLoading}
                  className="absolute right-2 bottom-2 text-blue-500 hover:text-blue-600 disabled:opacity-50"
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

      {/* Resolved status badge */}
      {comment.resolved && (
        <div className="border-t border-border px-4 py-2 flex items-center gap-1.5">
          <CheckCircle2 className="size-3.5 text-green-600" />
          <span className="text-xs text-green-600 font-medium">Resolved</span>
        </div>
      )}
    </div>
  )
}

// Reply item component
function ReplyItem({
  reply,
  onUpdate,
  isDocsmith = false,
}: {
  reply: Comment
  onUpdate: () => void
  /** AI-authored reply. Renders distinctly (sparkle avatar, AI badge),
   *  hides Edit, routes Delete through deleteAiReply. */
  isDocsmith?: boolean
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
    if (isDocsmith) {
      const ok = await deleteAiReply(reply.id)
      if (!ok) toast.error("Couldn't delete AI reply.")
    } else {
      await deleteComment(reply.id)
    }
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
    <div className={cn(
      'px-4 py-3 hover:bg-muted/50',
      isDocsmith && 'bg-accent-soft/40'
    )}>
      <div className="flex items-start gap-3">
        {isDocsmith ? (
          <div
            className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-soft text-accent shrink-0"
            title="Docsmith — AI assistant"
          >
            <Sparkles className="size-3.5" />
          </div>
        ) : (
          <div className={cn(
            'flex h-7 w-7 items-center justify-center rounded-full text-white text-xs font-medium shrink-0',
            getAvatarColor(reply.author_name)
          )}>
            {reply.author_name.slice(0, 2).toUpperCase()}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium">{reply.author_name}</p>
              {isDocsmith && (
                <span className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-accent-soft text-accent-deep">
                  AI
                </span>
              )}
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
                {!isDocsmith && (
                  <DropdownMenuItem onClick={() => setIsEditing(true)}>
                    <Pencil className="size-4" />
                    Edit
                  </DropdownMenuItem>
                )}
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
            <div className="text-sm text-foreground mt-1 [&>*:first-child]:mt-0">
              {renderChatMarkdown(reply.content)}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function CommentPanel({ documentId, documentTitle, activeRegion, activeCommentId, initialComments, onClose, onCommentsChange, refreshKey = 0, onCommentCardClick, regionsMap, onApplyRevision }: CommentPanelProps) {
  const [comments, setComments] = useState<Comment[]>(initialComments ?? [])
  const [isLoading, setIsLoading] = useState(!initialComments)
  const [activeTab, setActiveTab] = useState<'focus' | 'all' | 'past'>('focus')
  const [isAnsweringAll, setIsAnsweringAll] = useState(false)

  // Lazy + cached doc-markdown loader. The first card to ask triggers
  // the htmlToMarkdown pass; subsequent cards (and "Answer all") share
  // the same promise. Cleared whenever the document changes so a stale
  // markdown blob never leaks across docs.
  const markdownPromiseRef = useRef<Promise<string> | null>(null)
  useEffect(() => {
    markdownPromiseRef.current = null
  }, [documentId])
  const getMarkdown = useCallback((): Promise<string> => {
    if (!markdownPromiseRef.current) {
      markdownPromiseRef.current = getDocumentMarkdown(documentId, documentTitle)
    }
    return markdownPromiseRef.current
  }, [documentId, documentTitle])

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
  // Realtime event). If initialComments contained ROWS we skip the first
  // fetch — the parent already loaded data and re-fetching would just
  // flicker the spinner.
  //
  // Critical: we used to skip when `initialComments` was *truthy* (any
  // array, including []), which broke deep-link / hot-open flows where
  // the parent passes the empty default while its own loader is still
  // running — the panel would show "no comments" until refreshKey was
  // bumped or the user refreshed. Now we only skip when there's
  // actually data to show.
  const initializedRef = useRef(false)
  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true
      if (initialComments && initialComments.length > 0) return
    }
    fetchComments()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  // Sync prop changes back into local state. Without this, an empty
  // initialComments at mount + a later parent load (parent state
  // becomes [c1, c2, …]) would never reach the panel because we
  // initialise local state from the prop only once.
  useEffect(() => {
    if (initialComments && initialComments.length > 0) {
      setComments(initialComments)
      setIsLoading(false)
    }
  }, [initialComments])

  // When a comment highlight is clicked in the document, switch to Current
  // (resolved comments don't have highlights, so it must be open).
  useEffect(() => {
    if (activeCommentId) {
      setActiveTab('all')
    }
  }, [activeCommentId])

  // Get root comments (no parent)
  const rootComments = comments.filter(c => !c.parent_id)

  const currentComments = rootComments.filter(c => !c.resolved)
  const pastComments = rootComments.filter(c => c.resolved)

  // Focus: the most recently added comment
  const mostRecentComment = currentComments.length > 0
    ? [...currentComments].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
    : null

  const displayedComments = activeTab === 'focus'
    ? (mostRecentComment ? [mostRecentComment] : [])
    : activeTab === 'all'
      ? currentComments
      : pastComments

  // Sort: active comment first, then newest first
  const sortedComments = [...displayedComments].sort((a, b) => {
    if (activeCommentId) {
      if (a.id === activeCommentId) return -1
      if (b.id === activeCommentId) return 1
    }
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  })

  const handleAnswerAll = async () => {
    if (!currentComments.length) return
    setIsAnsweringAll(true)
    try {
      const markdown = await getMarkdown()
      if (!markdown) {
        toast.error('Could not load document context for AI.')
        return
      }
      const result = await answerCommentsWithAI(
        documentId,
        currentComments.map((c) => c.id),
        markdown,
      )
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(`Docsmith replied to ${result.count} comment${result.count === 1 ? '' : 's'}.`)
      await refreshAfterChange()
    } catch (e) {
      console.error('[comment-panel] answer-all failed:', e)
      toast.error('AI batch reply failed — please try again.')
    } finally {
      setIsAnsweringAll(false)
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="size-5 text-muted-foreground" />
          <h2 className="font-medium">Comments</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onClose}
            className="size-8 rounded-lg hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-1.5 px-4 py-2 border-b border-border shrink-0">
        <button
          onClick={() => setActiveTab('focus')}
          className={cn(
            'px-3 py-1.5 rounded-full text-xs font-medium transition-colors',
            activeTab === 'focus'
              ? 'bg-accent-soft text-accent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          Focus
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={cn(
            'px-3 py-1.5 rounded-full text-xs font-medium transition-colors',
            activeTab === 'all'
              ? 'bg-accent-soft text-accent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          All {currentComments.length > 0 && `(${currentComments.length})`}
        </button>
        <button
          onClick={() => setActiveTab('past')}
          className={cn(
            'px-3 py-1.5 rounded-full text-xs font-medium transition-colors',
            activeTab === 'past'
              ? 'bg-accent-soft text-accent'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted'
          )}
        >
          Past {pastComments.length > 0 && `(${pastComments.length})`}
        </button>
      </div>

      {/* Answer all — only in All view */}
      {activeTab === 'all' && currentComments.length > 0 && (
        <div className="px-4 py-2 border-b border-border shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleAnswerAll}
            disabled={isAnsweringAll}
            className="h-7 px-2 text-xs gap-1.5 text-accent hover:text-accent-deep hover:bg-accent-soft"
            title="Answer every open comment with Docsmith"
          >
            {isAnsweringAll ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Sparkles className="size-3.5" />
            )}
            Answer all
          </Button>
        </div>
      )}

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
                {activeTab === 'past'
                  ? 'No resolved comments yet'
                  : 'No open comments'}
              </p>
              {activeTab !== 'past' && (
                <p className="text-xs text-muted-foreground mt-1">
                  Select text and right-click to add a comment
                </p>
              )}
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
                getMarkdown={getMarkdown}
                focusMode={activeTab === 'focus'}
                regionContent={regionsMap?.[comment.region_key]}
                onApplyRevision={onApplyRevision}
              />
            ))
          )}
        </div>
      </div>

    </div>
  )
}

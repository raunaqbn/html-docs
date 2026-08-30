'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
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
} from '@/lib/actions/comment-ai'
import { getDocumentMarkdown } from '@/lib/ai/document-context'
import {
  getReactionsForComments,
  type ReactionSummary,
} from '@/lib/actions/comment-reactions'
import { ReactionBar } from '@/components/comments/reaction-bar'
import { MentionTextarea } from '@/components/comments/mention-textarea'

const DOCSMITH_NAME = 'Docsmith'

// True for comments authored by an AI agent — both the built-in
// "Docsmith" assistant and external agents acting via the v1 API.
// `author_type` is the explicit signal; the name check is a fallback
// for legacy Docsmith rows created before the column existed.
function isAgentAuthor(c: Comment): boolean {
  return (
    c.author_type === 'agent' ||
    (c.author_id === null && c.author_name === DOCSMITH_NAME)
  )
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
  /** Wide-screen comments use a document-synced margin rail. The default
   *  remains the full list/drawer used at narrower widths. */
  variant?: 'drawer' | 'floating'
  /** Viewport-relative anchor positions within the editor canvas. A null
   *  value represents a detached/unavailable anchor. */
  anchorTops?: Record<string, number | null>
}

// Comment Card Component - Google Docs style
function CommentCard({
  comment,
  documentId,
  isActive,
  onUpdate,
  onClick,
  getMarkdown,
  reactions,
  reactionsFor,
  onReactionsChange,
  compact = false,
  autoScrollIntoView = true,
}: {
  comment: Comment
  documentId: string
  isActive: boolean
  onUpdate: () => void
  onClick?: () => void
  /** Resolves the document's markdown context for AI features.
   *  Cached at the panel level so multiple cards share one fetch. */
  getMarkdown: () => Promise<string>
  /** Reaction summaries for this comment. */
  reactions: ReactionSummary[]
  /** Reaction summaries for a given (reply) comment id. */
  reactionsFor: (commentId: string) => ReactionSummary[]
  /** Refresh reaction summaries after any toggle in this thread. */
  onReactionsChange: () => void
  /** In the floating rail, inactive threads collapse to a readable preview. */
  compact?: boolean
  /** The floating rail follows the document, so it must not scroll itself. */
  autoScrollIntoView?: boolean
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(comment.content)
  const [replyContent, setReplyContent] = useState('')
  const [showReplyInput, setShowReplyInput] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isAnswering, setIsAnswering] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)

  // Scroll into view when active — smooth scroll to center the card
  // in the panel (Google Docs-style). 'nearest' avoids unnecessary
  // scrolling when the card is already visible.
  useEffect(() => {
    if (autoScrollIntoView && isActive && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [autoScrollIntoView, isActive])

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


  // Get initials and color for avatar


  return (
    <div
      ref={cardRef}
      data-comment-id={comment.id}
      onClick={() => onClick?.()}
      className={cn(
        'rounded-lg border bg-card shadow-sm transition-[border-color,box-shadow,opacity] duration-200 cursor-pointer',
        !compact && 'max-h-[min(24rem,calc(100vh-8rem))] overflow-y-auto overscroll-contain',
        isActive
          ? 'border-accent ring-2 ring-accent-soft shadow-md'
          : 'border-border hover:shadow-md',
        comment.resolved && 'opacity-60'
      )}
    >
      {/* Main comment */}
      <div className="p-4">
        {/* Header with avatar, name, date, and actions */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {isAgentAuthor(comment) ? (
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-accent shrink-0"
                title="AI agent"
              >
                <Sparkles className="size-4" />
              </div>
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-sm font-medium shrink-0">
                {comment.author_name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-medium text-foreground">
                  {comment.author_name}
                </p>
                {isAgentAuthor(comment) && (
                  <span className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-accent-soft text-accent-deep">
                    Agent
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
              </p>
            </div>
          </div>
          {!compact && (
            <div className="flex items-center gap-1">
              {!comment.resolved && (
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
                  comment.resolved
                    ? ''
                    : 'text-muted-foreground hover:text-foreground',
                )}
                style={comment.resolved ? { color: 'var(--callout-green)' } : undefined}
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
                  {!isAgentAuthor(comment) && (
                    <DropdownMenuItem onClick={() => setIsEditing(true)}>
                      <Pencil className="size-4" />
                      Edit
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={handleCopyContext}>
                    <ClipboardCopy className="size-4" />
                    Copy context for ChatGPT/Claude
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleDelete} className="text-destructive">
                    <Trash2 className="size-4" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>

        {/* Selected text highlight */}
        {!compact && comment.selected_text && !isEditing && (
          <div className="mt-3 -mx-1">
            <div className="bg-citron-wash px-3 py-2 rounded border-l-4 border-citron-mark">
              {comment.structured_anchor?.detached && (
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                  Detached from deleted text
                </p>
              )}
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
          <div
            className={cn(
              'mt-3 text-sm text-foreground [&>*:first-child]:mt-0',
              compact && 'line-clamp-2',
            )}
          >
            {renderChatMarkdown(comment.content)}
          </div>
        )}

        {/* Reactions */}
        {!compact && !isEditing && (
          <div className="mt-3">
            <ReactionBar
              commentId={comment.id}
              reactions={reactions}
              onChange={onReactionsChange}
            />
          </div>
        )}

      </div>

      {/* Replies */}
      {!compact && comment.replies && comment.replies.length > 0 && (
        <div className="border-t border-border">
          {comment.replies.map((reply) => (
            <ReplyItem
              key={reply.id}
              reply={reply}
              onUpdate={onUpdate}
              isDocsmith={isAgentAuthor(reply)}
              reactions={reactionsFor(reply.id)}
              onReactionsChange={onReactionsChange}
            />
          ))}
        </div>
      )}

      {/* Reply input */}
      {!compact && (showReplyInput || isActive) && (
        <div className="border-t border-border p-3">
          <div className="flex items-start gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-xs font-medium shrink-0">
              U
            </div>
            <div className="flex-1 relative">
              <MentionTextarea
                documentId={documentId}
                value={replyContent}
                onChange={setReplyContent}
                onSubmit={handleReply}
                rows={1}
                placeholder="Reply…"
                className="w-full resize-none text-sm border border-border rounded-2xl px-4 py-2 pr-10 min-h-[2.5rem] max-h-40 focus:outline-none focus:ring-2 focus:ring-citron-signal focus:border-accent"
              />
              {replyContent.trim() && (
                <button
                  onClick={handleReply}
                  disabled={isLoading}
                  className="absolute right-2 bottom-2 text-accent hover:text-accent-deep disabled:opacity-50"
                >
                  <Send className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Show reply button when not active and no reply input shown */}
      {!compact && !showReplyInput && !isActive && (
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
      {!compact && comment.resolved && (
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
  reactions,
  onReactionsChange,
}: {
  reply: Comment
  onUpdate: () => void
  /** AI-authored reply. Renders distinctly (sparkle avatar, AI badge),
   *  hides Edit, routes Delete through deleteAiReply. */
  isDocsmith?: boolean
  reactions: ReactionSummary[]
  onReactionsChange: () => void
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
    // Agent replies with a null author (Docsmith, or a token-mode API
    // agent) go through the admin-path delete; an agent-key reply carries
    // a real user_id and deletes like a normal comment.
    if (isDocsmith && reply.author_id === null) {
      const ok = await deleteAiReply(reply.id)
      if (!ok) toast.error("Couldn't delete AI reply.")
    } else {
      await deleteComment(reply.id)
    }
    setIsLoading(false)
    onUpdate()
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
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-secondary-foreground text-xs font-medium shrink-0">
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
          {!isEditing && (
            <div className="mt-2">
              <ReactionBar
                commentId={reply.id}
                reactions={reactions}
                onChange={onReactionsChange}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export function CommentPanel({
  documentId,
  documentTitle,
  activeRegion,
  activeCommentId,
  initialComments,
  onClose,
  onCommentsChange,
  refreshKey = 0,
  onCommentCardClick,
  variant = 'drawer',
  anchorTops = {},
}: CommentPanelProps) {
  const [comments, setComments] = useState<Comment[]>(initialComments ?? [])
  const [isLoading, setIsLoading] = useState(!initialComments)
  const [activeTab, setActiveTab] = useState<'all' | 'past'>('all')
  const [isAnsweringAll, setIsAnsweringAll] = useState(false)
  const floatingRailRef = useRef<HTMLDivElement>(null)
  const [floatingRailHeight, setFloatingRailHeight] = useState(0)
  const [floatingCardHeights, setFloatingCardHeights] = useState<Record<string, number>>({})
  // Reaction summaries keyed by comment id (roots + replies), loaded whenever
  // the comment set changes. `reactionsFor` returns [] for comments with none.
  const [reactions, setReactions] = useState<Record<string, ReactionSummary[]>>({})
  const reactionsFor = useCallback(
    (id: string): ReactionSummary[] => reactions[id] ?? [],
    [reactions],
  )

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
    // Deduplicate by id — Realtime + prop sync can race and produce
    // a brief double-render if both paths fire in the same tick.
    const seen = new Set<string>()
    setComments(data.filter((c) => {
      if (seen.has(c.id)) return false
      seen.add(c.id)
      return true
    }))
    setIsLoading(false)
  }, [documentId])

  // Load reaction summaries for every comment + reply currently shown.
  const loadReactions = useCallback(async () => {
    const ids: string[] = []
    for (const c of comments) {
      ids.push(c.id)
      for (const r of c.replies ?? []) ids.push(r.id)
    }
    if (ids.length === 0) {
      setReactions({})
      return
    }
    setReactions(await getReactionsForComments(ids))
  }, [comments])

  useEffect(() => {
    void loadReactions()
  }, [loadReactions])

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
      const seen = new Set<string>()
      setComments(initialComments.filter((c) => {
        if (seen.has(c.id)) return false
        seen.add(c.id)
        return true
      }))
      setIsLoading(false)
    }
  }, [initialComments])

  // Get root comments (no parent)
  const rootComments = comments.filter(c => !c.parent_id)

  const currentComments = rootComments.filter(c => !c.resolved)
  const pastComments = rootComments.filter(c => c.resolved)

  const displayedComments = activeTab === 'all' ? currentComments : pastComments

  // Sort by document position: comments are stored with created_at in
  // insertion order which roughly follows document order. Newest last so
  // the list reads top-to-bottom in the same order as the document —
  // clicking a highlight scrolls the panel to the right spot instead of
  // reordering the list (which was confusing users).
  const sortedComments = [...displayedComments].sort((a, b) => {
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })

  // Floating cards have dynamic heights (replies, editing, reactions). Observe
  // the real rendered boxes so collision packing remains correct as a thread
  // expands, instead of relying on a brittle fixed-height estimate.
  const floatingCommentIds = sortedComments.map((comment) => comment.id).join('|')
  useEffect(() => {
    if (variant !== 'floating' || !floatingRailRef.current) return
    const rail = floatingRailRef.current
    const updateRailHeight = () => setFloatingRailHeight(rail.clientHeight)
    const updateCardHeight = (element: Element) => {
      const id = (element as HTMLElement).dataset.floatingCommentId
      if (!id) return
      const height = Math.ceil(element.getBoundingClientRect().height)
      setFloatingCardHeights((previous) =>
        previous[id] === height ? previous : { ...previous, [id]: height },
      )
    }
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === rail) updateRailHeight()
        else updateCardHeight(entry.target)
      }
    })
    observer.observe(rail)
    rail.querySelectorAll('[data-floating-comment-id]').forEach((element) => {
      observer.observe(element)
      updateCardHeight(element)
    })
    updateRailHeight()
    return () => observer.disconnect()
  }, [activeCommentId, floatingCommentIds, variant])

  const floatingLayout = useMemo(() => {
    const headerBottom = 56
    const bottomInset = 12
    const gap = 12
    const viewportBottom = Math.max(headerBottom, floatingRailHeight - bottomInset)
    const items = sortedComments
      .map((comment) => {
        const anchorTop = anchorTops[comment.id]
        const height = floatingCardHeights[comment.id] ?? (comment.id === activeCommentId ? 280 : 104)
        return {
          comment,
          anchorTop,
          height,
          desiredTop: anchorTop == null ? headerBottom : anchorTop - 12,
        }
      })
      // Viewport-following rail: keep nearby anchors plus the active thread.
      // Far-away comments re-enter naturally as the document scrolls.
      .filter(({ comment, anchorTop, height }) =>
        comment.id === activeCommentId ||
        anchorTop == null ||
        (anchorTop > headerBottom - height && anchorTop < viewportBottom + height),
      )
      .sort((a, b) => {
        if (a.comment.id === activeCommentId) return -1
        if (b.comment.id === activeCommentId) return 1
        return a.desiredTop - b.desiredTop
      })

    const packed = items.reduce<Array<(typeof items)[number] & { top: number }>>(
      (result, item) => {
        const previous = result[result.length - 1]
        const cursor = previous
          ? previous.top + previous.height + gap
          : headerBottom
        return [...result, { ...item, top: Math.max(cursor, item.desiredTop) }]
      },
      [],
    )

    // If the cluster fits, pull it upward as a unit so the last card remains
    // visible without breaking the gap/collision guarantees.
    if (packed.length > 0) {
      const last = packed[packed.length - 1]
      const overflow = last.top + last.height - viewportBottom
      const availableShift = Math.max(0, packed[0].top - headerBottom)
      const shift = Math.min(Math.max(0, overflow), availableShift)
      if (shift > 0) {
        return packed.map((item) => ({ ...item, top: item.top - shift }))
      }
    }

    return packed
  }, [activeCommentId, anchorTops, floatingCardHeights, floatingRailHeight, sortedComments])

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

  if (variant === 'floating') {
    return (
      <div ref={floatingRailRef} className="relative h-full w-full pointer-events-none">
        <div className="pointer-events-auto absolute inset-x-0 top-0 z-20 flex h-11 items-center justify-between rounded-lg border border-border bg-card px-2 shadow-sm">
          <div className="flex items-center gap-1">
            <MessageSquare className="ml-1 size-4 text-muted-foreground" />
            <button
              onClick={() => setActiveTab('all')}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal',
                activeTab === 'all' ? 'bg-accent-soft text-accent' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              Open {currentComments.length > 0 && `(${currentComments.length})`}
            </button>
            <button
              onClick={() => setActiveTab('past')}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal',
                activeTab === 'past' ? 'bg-accent-soft text-accent' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              Past {pastComments.length > 0 && `(${pastComments.length})`}
            </button>
          </div>
          <div className="flex items-center gap-0.5">
            {activeTab === 'all' && currentComments.length > 0 && (
              <button
                onClick={handleAnswerAll}
                disabled={isAnsweringAll}
                className="flex size-8 items-center justify-center rounded-md text-accent transition-colors hover:bg-accent-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
                title="Answer every open comment with Docsmith"
              >
                {isAnsweringAll ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              </button>
            )}
            <button
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
              aria-label="Close comments"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="pointer-events-auto absolute inset-x-0 top-14 rounded-lg border border-border bg-card p-4 text-center text-sm text-muted-foreground shadow-sm">
            Loading comments…
          </div>
        ) : sortedComments.length === 0 ? (
          <div className="pointer-events-auto absolute inset-x-0 top-14 rounded-lg border border-border bg-card p-4 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">
              {activeTab === 'past' ? 'No resolved comments yet' : 'No open comments'}
            </p>
            {activeTab !== 'past' && (
              <p className="mt-1 text-xs text-muted-foreground">Select text and right-click to add one</p>
            )}
          </div>
        ) : (
          floatingLayout.map(({ comment, top, anchorTop }) => (
            <div
              key={comment.id}
              data-floating-comment-id={comment.id}
              className="pointer-events-auto absolute inset-x-0 transition-[top] duration-150 ease-out"
              style={{ top }}
            >
              {anchorTop != null && Math.abs(top - (anchorTop - 12)) > 8 && (
                <div
                  aria-hidden="true"
                  className="absolute right-full top-5 h-px w-4 bg-border"
                />
              )}
              <CommentCard
                comment={comment}
                documentId={documentId}
                isActive={comment.id === activeCommentId}
                compact={comment.id !== activeCommentId}
                autoScrollIntoView={false}
                onUpdate={refreshAfterChange}
                onClick={() => onCommentCardClick?.(comment.id)}
                getMarkdown={getMarkdown}
                reactions={reactionsFor(comment.id)}
                reactionsFor={reactionsFor}
                onReactionsChange={loadReactions}
              />
            </div>
          ))
        )}
      </div>
    )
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
            aria-label="Close comments"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-1.5 px-4 py-2 border-b border-border shrink-0">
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
                reactions={reactionsFor(comment.id)}
                reactionsFor={reactionsFor}
                onReactionsChange={loadReactions}
              />
            ))
          )}
        </div>
      </div>

    </div>
  )
}

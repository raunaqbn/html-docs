'use client'

import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Check, MessageSquare, MoreHorizontal, Pencil, Reply, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { Comment } from '@/lib/actions/comments'
import {
  createComment,
  updateComment,
  deleteComment,
  toggleCommentResolved,
} from '@/lib/actions/comments'

interface CommentItemProps {
  comment: Comment
  documentId: string
  onUpdate: () => void
  depth?: number
}

function CommentItem({ comment, documentId, onUpdate, depth = 0 }: CommentItemProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [isReplying, setIsReplying] = useState(false)
  const [editContent, setEditContent] = useState(comment.content)
  const [replyContent, setReplyContent] = useState('')
  const [isLoading, setIsLoading] = useState(false)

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
    await createComment(documentId, comment.region_key, replyContent, comment.id)
    setReplyContent('')
    setIsReplying(false)
    setIsLoading(false)
    onUpdate()
  }

  const handleResolve = async () => {
    setIsLoading(true)
    await toggleCommentResolved(comment.id)
    setIsLoading(false)
    onUpdate()
  }

  const isRoot = depth === 0

  return (
    <div 
      className={cn('space-y-2', depth > 0 && 'ml-6 border-l-2 border-muted pl-4')}
      data-comment-id={comment.id}
    >
      <div
        className={cn(
          'group rounded-lg border bg-card p-3 transition-all',
          comment.resolved && isRoot && 'border-green-500/30 bg-green-500/5'
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary"
            >
              {comment.author_name.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <p className="text-sm font-medium">{comment.author_name}</p>
              <p className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
              </p>
            </div>
          </div>
          
          <div className="flex items-center gap-1">
            {isRoot && (
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={handleResolve}
                disabled={isLoading}
                className={cn(
                  'opacity-0 transition-opacity group-hover:opacity-100',
                  comment.resolved && 'opacity-100 text-green-600'
                )}
              >
                <Check className="size-4" />
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="opacity-0 transition-opacity group-hover:opacity-100"
                >
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setIsEditing(true)}>
                  <Pencil className="size-4" />
                  Edit
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setIsReplying(true)}>
                  <Reply className="size-4" />
                  Reply
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleDelete} className="text-destructive">
                  <Trash2 className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Show selected text if available */}
        {comment.selected_text && !isEditing && (
          <div className="mt-2 mb-2">
            <p className="text-xs bg-yellow-100 dark:bg-yellow-900/30 px-2 py-1 rounded border-l-2 border-yellow-400 italic line-clamp-2">
              &ldquo;{comment.selected_text}&rdquo;
            </p>
          </div>
        )}

        {isEditing ? (
          <div className="mt-2 space-y-2">
            <Textarea
              value={editContent}
              onChange={(e) => setEditContent(e.target.value)}
              className="min-h-20"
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
          <p className="mt-2 text-sm whitespace-pre-wrap">{comment.content}</p>
        )}
      </div>

      {isReplying && (
        <div className="ml-6 space-y-2 border-l-2 border-muted pl-4">
          <Textarea
            value={replyContent}
            onChange={(e) => setReplyContent(e.target.value)}
            placeholder="Write a reply..."
            className="min-h-20"
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleReply} disabled={isLoading}>
              Reply
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setIsReplying(false)
                setReplyContent('')
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Render replies */}
      {comment.replies && comment.replies.length > 0 && (
        <div className="space-y-2">
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              documentId={documentId}
              onUpdate={onUpdate}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

interface CommentThreadProps {
  comments: Comment[]
  documentId: string
  regionKey: string
  onUpdate: () => void
}

export function CommentThread({ comments, documentId, regionKey, onUpdate }: CommentThreadProps) {
  const [newComment, setNewComment] = useState('')
  const [isAdding, setIsAdding] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  const handleAddComment = async () => {
    if (!newComment.trim()) return
    setIsLoading(true)
    await createComment(documentId, regionKey, newComment)
    setNewComment('')
    setIsAdding(false)
    setIsLoading(false)
    onUpdate()
  }

  const regionComments = comments.filter((c) => c.region_key === regionKey)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-medium">
          <MessageSquare className="size-4" />
          Comments ({regionComments.length})
        </h3>
        {!isAdding && (
          <Button size="sm" variant="outline" onClick={() => setIsAdding(true)}>
            Add Comment
          </Button>
        )}
      </div>

      {isAdding && (
        <div className="space-y-2">
          <Textarea
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            placeholder="Write a comment..."
            className="min-h-24"
            autoFocus
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={handleAddComment} disabled={isLoading}>
              Post
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setIsAdding(false)
                setNewComment('')
              }}
            >
              <X className="size-4" />
              Cancel
            </Button>
          </div>
        </div>
      )}

      {regionComments.length === 0 && !isAdding ? (
        <p className="text-center text-sm text-muted-foreground py-4">
          No comments yet. Be the first to add one!
        </p>
      ) : (
        <div className="space-y-3">
          {regionComments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              documentId={documentId}
              onUpdate={onUpdate}
            />
          ))}
        </div>
      )}
    </div>
  )
}

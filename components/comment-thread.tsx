"use client"

import { useState, useCallback } from "react"
import { formatDistanceToNow } from "date-fns"
import { 
  MessageSquare, 
  Check, 
  RotateCcw, 
  Trash2, 
  Send,
  MoreHorizontal,
  Reply
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"
import type { Comment, CommentThread as CommentThreadType } from "@/lib/actions/comments"
import { 
  replyToComment, 
  resolveThread, 
  unresolveThread,
  deleteComment,
} from "@/lib/actions/comments"

interface CommentThreadProps {
  thread: CommentThreadType
  documentId: string
  onUpdate: () => void
}

export function CommentThread({ thread, documentId, onUpdate }: CommentThreadProps) {
  const [isReplying, setIsReplying] = useState(false)
  const [replyContent, setReplyContent] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  
  const rootComment = thread.comments.find(c => !c.parent_id)
  const replies = thread.comments.filter(c => c.parent_id)
  
  const handleReply = useCallback(async () => {
    if (!replyContent.trim() || !rootComment) return
    
    setIsSubmitting(true)
    try {
      await replyToComment(documentId, thread.thread_id, rootComment.id, replyContent.trim())
      setReplyContent("")
      setIsReplying(false)
      onUpdate()
    } catch (error) {
      console.error("Failed to reply:", error)
    } finally {
      setIsSubmitting(false)
    }
  }, [documentId, thread.thread_id, rootComment, replyContent, onUpdate])
  
  const handleResolve = useCallback(async () => {
    try {
      if (thread.resolved) {
        await unresolveThread(thread.thread_id)
      } else {
        await resolveThread(thread.thread_id)
      }
      onUpdate()
    } catch (error) {
      console.error("Failed to toggle resolve:", error)
    }
  }, [thread.thread_id, thread.resolved, onUpdate])
  
  const handleDelete = useCallback(async (commentId: string) => {
    try {
      await deleteComment(commentId)
      onUpdate()
    } catch (error) {
      console.error("Failed to delete comment:", error)
    }
  }, [onUpdate])
  
  if (!rootComment) return null
  
  return (
    <div className={cn(
      "rounded-lg border bg-card p-4 transition-opacity",
      thread.resolved && "opacity-60"
    )}>
      {/* Root comment */}
      <div className="flex gap-3">
        <div 
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white"
          style={{ backgroundColor: getColorForUser(rootComment.user_id) }}
        >
          {(rootComment.user_name || "U").charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-sm truncate">
                {rootComment.user_name || "Unknown User"}
              </span>
              <span className="text-xs text-muted-foreground shrink-0">
                {formatDistanceToNow(new Date(rootComment.created_at), { addSuffix: true })}
              </span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={handleResolve}>
                  {thread.resolved ? (
                    <>
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Reopen
                    </>
                  ) : (
                    <>
                      <Check className="mr-2 h-4 w-4" />
                      Resolve
                    </>
                  )}
                </DropdownMenuItem>
                <DropdownMenuItem 
                  onClick={() => handleDelete(rootComment.id)}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="mt-1 text-sm">{rootComment.content}</p>
          
          {thread.resolved && (
            <div className="mt-2 flex items-center gap-1 text-xs text-green-600">
              <Check className="h-3 w-3" />
              Resolved
            </div>
          )}
        </div>
      </div>
      
      {/* Replies */}
      {replies.length > 0 && (
        <div className="mt-4 space-y-3 border-l-2 border-muted pl-4 ml-4">
          {replies.map((reply) => (
            <div key={reply.id} className="flex gap-3">
              <div 
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white"
                style={{ backgroundColor: getColorForUser(reply.user_id) }}
              >
                {(reply.user_name || "U").charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-xs truncate">
                    {reply.user_name || "Unknown User"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(reply.created_at), { addSuffix: true })}
                  </span>
                </div>
                <p className="mt-0.5 text-sm">{reply.content}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      
      {/* Reply input */}
      {!thread.resolved && (
        <div className="mt-3">
          {isReplying ? (
            <div className="space-y-2">
              <Textarea
                placeholder="Write a reply..."
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                className="min-h-[80px] text-sm"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <Button 
                  variant="ghost" 
                  size="sm"
                  onClick={() => {
                    setIsReplying(false)
                    setReplyContent("")
                  }}
                >
                  Cancel
                </Button>
                <Button 
                  size="sm"
                  onClick={handleReply}
                  disabled={!replyContent.trim() || isSubmitting}
                >
                  <Send className="h-3 w-3" />
                  Reply
                </Button>
              </div>
            </div>
          ) : (
            <Button 
              variant="ghost" 
              size="sm" 
              className="text-xs"
              onClick={() => setIsReplying(true)}
            >
              <Reply className="h-3 w-3" />
              Reply
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

// Generate a consistent color for a user ID
function getColorForUser(userId: string): string {
  const colors = [
    "#E57373", "#F06292", "#BA68C8", "#9575CD",
    "#7986CB", "#64B5F6", "#4FC3F7", "#4DD0E1",
    "#4DB6AC", "#81C784", "#AED581", "#DCE775",
    "#FFD54F", "#FFB74D", "#FF8A65", "#A1887F",
  ]
  
  // Simple hash of userId to pick a color
  let hash = 0
  for (let i = 0; i < userId.length; i++) {
    hash = ((hash << 5) - hash) + userId.charCodeAt(i)
    hash = hash & hash
  }
  
  return colors[Math.abs(hash) % colors.length]
}

interface CommentSidebarProps {
  threads: CommentThreadType[]
  documentId: string
  onUpdate: () => void
  activeRegion: string | null
}

export function CommentSidebar({ threads, documentId, onUpdate, activeRegion }: CommentSidebarProps) {
  const [showResolved, setShowResolved] = useState(false)
  
  // Filter threads by region if one is selected
  const filteredThreads = activeRegion 
    ? threads.filter(t => t.region_key === activeRegion)
    : threads
  
  // Separate resolved and unresolved
  const unresolvedThreads = filteredThreads.filter(t => !t.resolved)
  const resolvedThreads = filteredThreads.filter(t => t.resolved)
  
  const displayThreads = showResolved ? filteredThreads : unresolvedThreads
  
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b p-4">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5" />
          <h2 className="font-semibold">Comments</h2>
          <span className="text-xs text-muted-foreground">
            ({unresolvedThreads.length} open)
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowResolved(!showResolved)}
          className="text-xs"
        >
          {showResolved ? "Hide resolved" : `Show resolved (${resolvedThreads.length})`}
        </Button>
      </div>
      
      <div className="flex-1 overflow-auto p-4">
        {activeRegion && (
          <p className="mb-3 text-xs text-muted-foreground">
            Showing comments for: <span className="font-medium">{activeRegion}</span>
          </p>
        )}
        
        {displayThreads.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <MessageSquare className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm text-muted-foreground">
              {activeRegion 
                ? "No comments on this region yet"
                : "No comments yet"
              }
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {displayThreads.map((thread) => (
              <CommentThread
                key={thread.thread_id}
                thread={thread}
                documentId={documentId}
                onUpdate={onUpdate}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

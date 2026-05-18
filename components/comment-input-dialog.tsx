'use client'

import { useState, useRef, useEffect } from 'react'
import { Loader2, Pencil, MessageCircleQuestion, Send } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

export type CommentAction = 'comment' | 'refine' | 'answer'

interface CommentInputDialogProps {
  selectedText: string
  position: { x: number; y: number }
  onSubmit: (comment: string, action: CommentAction) => void
  onCancel: () => void
}

export function CommentInputDialog({
  selectedText,
  position,
  onSubmit,
  onCancel,
}: CommentInputDialogProps) {
  const [comment, setComment] = useState('')
  const [adjustedPosition, setAdjustedPosition] = useState(position)
  const [loading, setLoading] = useState<CommentAction | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!containerRef.current) return
    const rect = containerRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    let x = position.x
    let y = position.y
    if (x + rect.width > vw) x = vw - rect.width - 16
    if (y + rect.height > vh) y = vh - rect.height - 16
    if (x < 8) x = 8
    if (y < 8) y = 8
    setAdjustedPosition({ x, y })
  }, [position])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onCancel])

  const handleSubmit = (action: CommentAction) => {
    if (!comment.trim() || loading) return
    setLoading(action)
    onSubmit(comment.trim(), action)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSubmit('comment')
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-[9998]" onClick={onCancel} />

      <div
        ref={containerRef}
        className="fixed z-[9999] w-72 rounded-lg border bg-card shadow-lg overflow-hidden"
        style={{
          left: adjustedPosition.x,
          top: adjustedPosition.y,
          borderColor: 'var(--border)',
        }}
      >
        {selectedText && (
          <div className="px-3 pt-3 pb-2">
            <p className="text-xs text-muted-foreground line-clamp-2 italic">
              &ldquo;{selectedText}&rdquo;
            </p>
          </div>
        )}

        <div className="px-3 pb-2 pt-2">
          <Textarea
            ref={textareaRef}
            placeholder="Add a comment..."
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={handleKeyDown}
            className="min-h-[60px] resize-none bg-transparent border-0 p-0 text-sm focus-visible:ring-0 placeholder:text-muted-foreground/60"
          />
        </div>

        <div className="flex items-center gap-1 px-2 py-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <button
            onClick={() => handleSubmit('refine')}
            disabled={!comment.trim() || !!loading}
            title="Apply this feedback to the document"
            className="flex items-center gap-1 text-[11px] px-2 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {loading === 'refine' ? <Loader2 className="size-3 animate-spin" /> : <Pencil className="size-3" />}
            Refine
          </button>
          <button
            onClick={() => handleSubmit('answer')}
            disabled={!comment.trim() || !!loading}
            title="Answer this question using the document"
            className="flex items-center gap-1 text-[11px] px-2 py-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {loading === 'answer' ? <Loader2 className="size-3 animate-spin" /> : <MessageCircleQuestion className="size-3" />}
            Answer
          </button>
          <div className="flex-1" />
          <button
            onClick={() => handleSubmit('comment')}
            disabled={!comment.trim() || !!loading}
            className="size-7 flex items-center justify-center rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            {loading === 'comment' ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          </button>
        </div>
      </div>
    </>
  )
}

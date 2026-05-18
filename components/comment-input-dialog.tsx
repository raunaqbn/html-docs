'use client'

import { useState, useRef, useEffect } from 'react'
import { Send } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

interface CommentInputDialogProps {
  selectedText: string
  position: { x: number; y: number }
  onSubmit: (comment: string) => void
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

  const handleSubmit = () => {
    if (comment.trim()) onSubmit(comment.trim())
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSubmit()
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

        <div className="flex items-center justify-between px-3 py-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <span className="text-[10px] text-muted-foreground">⌘ Enter</span>
          <button
            onClick={handleSubmit}
            disabled={!comment.trim()}
            className="size-7 flex items-center justify-center rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Send className="size-3.5" />
          </button>
        </div>
      </div>
    </>
  )
}

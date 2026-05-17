'use client'

import { useState, useRef, useEffect } from 'react'
import { X, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    
    let x = position.x
    let y = position.y
    
    if (x + rect.width > viewportWidth) {
      x = viewportWidth - rect.width - 20
    }
    if (y + rect.height > viewportHeight) {
      y = viewportHeight - rect.height - 20
    }
    if (x < 10) x = 10
    if (y < 10) y = 10
    
    setAdjustedPosition({ x, y })
  }, [position])

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel()
      }
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [onCancel])

  const handleSubmit = () => {
    if (comment.trim()) {
      onSubmit(comment.trim())
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 z-[9998] bg-foreground/5" 
        onClick={onCancel}
      />
      
      {/* Dialog */}
      <div
        ref={containerRef}
        className="fixed z-[9999] w-80 rounded-xl border bg-card shadow-xl"
        style={{ 
          left: adjustedPosition.x, 
          top: adjustedPosition.y,
          borderColor: 'var(--border)'
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-4 pb-0">
          <p className="eyebrow">Add Comment</p>
          <button
            onClick={onCancel}
            className="rounded p-1 hover:bg-muted transition-colors -mt-1 -mr-1"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>

        {/* Selected text preview */}
        <div className="px-4 py-3">
          <div className="callout callout-purple">
            <p className="text-sm line-clamp-3 font-serif italic">
              &ldquo;{selectedText}&rdquo;
            </p>
          </div>
        </div>

        {/* Comment input */}
        <div className="px-4 pb-4">
          <Textarea
            ref={textareaRef}
            placeholder="Write your comment…  **bold**, *italic*, - lists, `code` supported"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={handleKeyDown}
            className="min-h-[80px] resize-none bg-muted/50 border-0 focus-visible:ring-1 focus-visible:ring-accent"
          />
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t px-4 py-3" style={{ borderColor: 'var(--border)' }}>
          <p className="text-xs text-muted-foreground font-mono">
            ⌘+Enter to submit
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button 
              size="sm" 
              onClick={handleSubmit}
              disabled={!comment.trim()}
              className="bg-accent hover:bg-accent/90 text-accent-foreground"
            >
              <Send className="size-3.5 mr-1.5" />
              Comment
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}

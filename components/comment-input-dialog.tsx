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

  // Focus textarea on mount
  useEffect(() => {
    textareaRef.current?.focus()
  }, [])

  // Adjust position to stay in viewport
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

  // Close on escape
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
        className="fixed inset-0 z-[9998]" 
        onClick={onCancel}
      />
      
      {/* Dialog */}
      <div
        ref={containerRef}
        className="fixed z-[9999] w-80 rounded-lg border bg-popover p-4 shadow-xl"
        style={{ left: adjustedPosition.x, top: adjustedPosition.y }}
      >
        {/* Header with selected text preview */}
        <div className="mb-3 flex items-start justify-between">
          <div className="flex-1 mr-2">
            <p className="text-xs font-medium text-muted-foreground mb-1">Commenting on:</p>
            <p className="text-sm bg-yellow-100 dark:bg-yellow-900/30 px-2 py-1 rounded border-l-2 border-yellow-400 line-clamp-2">
              {selectedText}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onCancel}
            className="shrink-0"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Comment input */}
        <Textarea
          ref={textareaRef}
          placeholder="Add your comment..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          onKeyDown={handleKeyDown}
          className="min-h-[80px] resize-none"
        />

        {/* Actions */}
        <div className="mt-3 flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Cmd+Enter to submit
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={onCancel}>
              Cancel
            </Button>
            <Button 
              size="sm" 
              onClick={handleSubmit}
              disabled={!comment.trim()}
            >
              <Send className="size-4" />
              Comment
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}

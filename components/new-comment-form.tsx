"use client"

import { useState, useCallback } from "react"
import { Send, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { createComment } from "@/lib/actions/comments"

interface NewCommentFormProps {
  documentId: string
  regionKey: string
  onSubmit: () => void
  onCancel?: () => void
}

export function NewCommentForm({ documentId, regionKey, onSubmit, onCancel }: NewCommentFormProps) {
  const [content, setContent] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  
  const handleSubmit = useCallback(async () => {
    if (!content.trim()) return
    
    setIsSubmitting(true)
    try {
      await createComment(documentId, regionKey, content.trim())
      setContent("")
      onSubmit()
    } catch (error) {
      console.error("Failed to create comment:", error)
    } finally {
      setIsSubmitting(false)
    }
  }, [documentId, regionKey, content, onSubmit])
  
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      handleSubmit()
    }
  }
  
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-medium text-muted-foreground">
          Comment on: {regionKey}
        </span>
        {onCancel && (
          <Button variant="ghost" size="sm" className="h-6 w-6 p-0" onClick={onCancel}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
      <Textarea
        placeholder="Add a comment..."
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        className="min-h-[80px] text-sm mb-2"
        autoFocus
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-muted-foreground">
          {"\u2318"}+Enter to submit
        </span>
        <Button
          size="sm"
          onClick={handleSubmit}
          disabled={!content.trim() || isSubmitting}
        >
          <Send className="h-3 w-3" />
          Comment
        </Button>
      </div>
    </div>
  )
}

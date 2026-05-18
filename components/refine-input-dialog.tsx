'use client'

import { useState, useRef, useEffect } from 'react'
import { Send, Wand2 } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

interface RefineInputDialogProps {
  selectedText: string
  position: { x: number; y: number }
  onSubmit: (instruction: string) => void
  onCancel: () => void
}

export function RefineInputDialog({
  selectedText,
  position,
  onSubmit,
  onCancel,
}: RefineInputDialogProps) {
  const [instruction, setInstruction] = useState('')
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
    if (instruction.trim()) onSubmit(instruction.trim())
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
        <div className="flex items-center gap-2 px-3 pt-3 pb-1">
          <Wand2 className="size-3.5 text-accent shrink-0" />
          <span className="text-xs font-medium text-muted-foreground">Refine with AI</span>
        </div>

        {selectedText && (
          <div className="px-3 pt-1 pb-1">
            <p className="text-xs text-muted-foreground line-clamp-2 italic">
              &ldquo;{selectedText}&rdquo;
            </p>
          </div>
        )}

        <div className="px-3 pb-2 pt-2">
          <Textarea
            ref={textareaRef}
            placeholder="How should this be refined?"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            onKeyDown={handleKeyDown}
            className="min-h-[60px] resize-none bg-transparent border-0 p-0 text-sm focus-visible:ring-0 placeholder:text-muted-foreground/60"
          />
        </div>

        <div className="flex items-center justify-end px-3 py-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <button
            onClick={handleSubmit}
            disabled={!instruction.trim()}
            className="size-7 flex items-center justify-center rounded-md bg-foreground text-background hover:bg-foreground/90 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Send className="size-3.5" />
          </button>
        </div>
      </div>
    </>
  )
}

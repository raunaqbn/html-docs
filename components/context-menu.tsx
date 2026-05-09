'use client'

import { useEffect, useRef, useState } from 'react'
import { MessageSquare, Lightbulb, Scissors, Copy, ClipboardPaste } from 'lucide-react'

interface ContextMenuProps {
  x: number
  y: number
  onClose: () => void
  onComment: () => void
  onSuggestEdit: () => void
  hasSelection: boolean
}

export function ContextMenu({
  x,
  y,
  onClose,
  onComment,
  onSuggestEdit,
  hasSelection,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y })

  // Adjust position to keep menu in viewport
  useEffect(() => {
    if (!menuRef.current) return
    
    const rect = menuRef.current.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    
    let adjustedX = x
    let adjustedY = y
    
    if (x + rect.width > viewportWidth) {
      adjustedX = viewportWidth - rect.width - 10
    }
    if (y + rect.height > viewportHeight) {
      adjustedY = viewportHeight - rect.height - 10
    }
    
    setPosition({ x: adjustedX, y: adjustedY })
  }, [x, y])

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onClose])

  const handleCut = () => {
    document.execCommand('cut')
    onClose()
  }

  const handleCopy = () => {
    document.execCommand('copy')
    onClose()
  }

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      document.execCommand('insertText', false, text)
    } catch {
      document.execCommand('paste')
    }
    onClose()
  }

  return (
    <div
      ref={menuRef}
      className="fixed z-[9999] min-w-[200px] rounded-lg border bg-popover py-1 shadow-lg"
      style={{ left: position.x, top: position.y }}
    >
      {/* Edit actions */}
      <div className="border-b px-1 py-1">
        <button
          onClick={handleCut}
          disabled={!hasSelection}
          className="flex w-full items-center gap-3 rounded px-3 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Scissors className="size-4" />
          <span className="flex-1 text-left">Cut</span>
          <span className="text-xs text-muted-foreground">Cmd+X</span>
        </button>
        <button
          onClick={handleCopy}
          disabled={!hasSelection}
          className="flex w-full items-center gap-3 rounded px-3 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Copy className="size-4" />
          <span className="flex-1 text-left">Copy</span>
          <span className="text-xs text-muted-foreground">Cmd+C</span>
        </button>
        <button
          onClick={handlePaste}
          className="flex w-full items-center gap-3 rounded px-3 py-2 text-sm text-foreground hover:bg-accent"
        >
          <ClipboardPaste className="size-4" />
          <span className="flex-1 text-left">Paste</span>
          <span className="text-xs text-muted-foreground">Cmd+V</span>
        </button>
      </div>

      {/* Comment and suggest */}
      <div className="px-1 py-1">
        <button
          onClick={() => {
            onComment()
            onClose()
          }}
          disabled={!hasSelection}
          className="flex w-full items-center gap-3 rounded px-3 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <MessageSquare className="size-4" />
          <span className="flex-1 text-left">Comment</span>
          <span className="text-xs text-muted-foreground">Cmd+Alt+M</span>
        </button>
        <button
          onClick={() => {
            onSuggestEdit()
            onClose()
          }}
          disabled={!hasSelection}
          className="flex w-full items-center gap-3 rounded px-3 py-2 text-sm text-foreground hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Lightbulb className="size-4" />
          <span className="flex-1 text-left">Suggest edits</span>
        </button>
      </div>
    </div>
  )
}

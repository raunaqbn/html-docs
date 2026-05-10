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

  const MenuItem = ({ 
    onClick, 
    disabled, 
    icon: Icon, 
    label, 
    shortcut 
  }: { 
    onClick: () => void
    disabled?: boolean
    icon: React.ElementType
    label: string
    shortcut?: string
  }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <Icon className="size-4 text-muted-foreground" />
      <span className="flex-1 text-left text-foreground">{label}</span>
      {shortcut && (
        <span className="text-xs text-muted-foreground font-mono">{shortcut}</span>
      )}
    </button>
  )

  return (
    <div
      ref={menuRef}
      className="fixed z-[9999] min-w-[220px] rounded-lg border bg-card p-1.5 shadow-lg"
      style={{ 
        left: position.x, 
        top: position.y,
        borderColor: 'var(--border)'
      }}
    >
      {/* Edit actions */}
      <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
        <MenuItem onClick={handleCut} disabled={!hasSelection} icon={Scissors} label="Cut" shortcut="⌘X" />
        <MenuItem onClick={handleCopy} disabled={!hasSelection} icon={Copy} label="Copy" shortcut="⌘C" />
        <MenuItem onClick={handlePaste} icon={ClipboardPaste} label="Paste" shortcut="⌘V" />
      </div>

      {/* Comment and suggest — enabled regardless of selection so users can
          comment on a whole paragraph by just right-clicking it (matches
          Google Docs / Notion UX, and works around browsers where the
          shadow DOM selection isn't readable). */}
      <div>
        <MenuItem 
          onClick={() => { onComment(); onClose() }} 
          icon={MessageSquare} 
          label={hasSelection ? "Comment on selection" : "Comment on this block"} 
          shortcut="⌘⌥M" 
        />
        <MenuItem 
          onClick={() => { onSuggestEdit(); onClose() }} 
          icon={Lightbulb} 
          label={hasSelection ? "Suggest edits" : "Suggest edits to this block"} 
        />
      </div>
    </div>
  )
}

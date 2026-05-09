'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { Bold, Italic, Underline, Strikethrough, Link, Unlink, Highlighter } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface FloatingToolbarProps {
  containerRef: React.RefObject<HTMLDivElement | null>
}

export function FloatingToolbar({ containerRef }: FloatingToolbarProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0 })
  const [activeFormats, setActiveFormats] = useState<Set<string>>(new Set())
  const toolbarRef = useRef<HTMLDivElement>(null)

  const updateToolbar = useCallback(() => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      setIsVisible(false)
      return
    }

    const range = selection.getRangeAt(0)
    const container = containerRef.current

    // Check if selection is within our container
    if (!container || !container.contains(range.commonAncestorContainer)) {
      // Check inside shadow root
      const shadowRoot = container?.shadowRoot
      if (!shadowRoot) {
        setIsVisible(false)
        return
      }
    }

    const rect = range.getBoundingClientRect()
    const containerRect = container?.getBoundingClientRect() || { top: 0, left: 0 }

    // Position toolbar above selection
    const toolbarHeight = 40
    const top = rect.top - containerRect.top - toolbarHeight - 8
    const left = rect.left - containerRect.left + (rect.width / 2)

    setPosition({ top: Math.max(0, top), left })
    setIsVisible(true)

    // Check active formats
    const formats = new Set<string>()
    if (document.queryCommandState('bold')) formats.add('bold')
    if (document.queryCommandState('italic')) formats.add('italic')
    if (document.queryCommandState('underline')) formats.add('underline')
    if (document.queryCommandState('strikethrough')) formats.add('strikethrough')
    setActiveFormats(formats)
  }, [containerRef])

  useEffect(() => {
    const handleSelectionChange = () => {
      updateToolbar()
    }

    const handleMouseUp = () => {
      setTimeout(updateToolbar, 10)
    }

    document.addEventListener('selectionchange', handleSelectionChange)
    document.addEventListener('mouseup', handleMouseUp)

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange)
      document.removeEventListener('mouseup', handleMouseUp)
    }
  }, [updateToolbar])

  const execCommand = (command: string, value?: string) => {
    document.execCommand(command, false, value)
    updateToolbar()
  }

  const handleLink = () => {
    const url = prompt('Enter URL:')
    if (url) {
      execCommand('createLink', url)
    }
  }

  const handleUnlink = () => {
    execCommand('unlink')
  }

  const handleHighlight = () => {
    execCommand('hiliteColor', '#fef08a')
  }

  if (!isVisible) return null

  return (
    <div
      ref={toolbarRef}
      className="absolute z-50 flex items-center gap-0.5 rounded-lg border bg-background p-1 shadow-lg"
      style={{
        top: position.top,
        left: position.left,
        transform: 'translateX(-50%)',
      }}
      onMouseDown={(e) => e.preventDefault()} // Prevent losing selection
    >
      <ToolbarButton
        icon={<Bold className="size-4" />}
        isActive={activeFormats.has('bold')}
        onClick={() => execCommand('bold')}
        title="Bold (Cmd+B)"
      />
      <ToolbarButton
        icon={<Italic className="size-4" />}
        isActive={activeFormats.has('italic')}
        onClick={() => execCommand('italic')}
        title="Italic (Cmd+I)"
      />
      <ToolbarButton
        icon={<Underline className="size-4" />}
        isActive={activeFormats.has('underline')}
        onClick={() => execCommand('underline')}
        title="Underline (Cmd+U)"
      />
      <ToolbarButton
        icon={<Strikethrough className="size-4" />}
        isActive={activeFormats.has('strikethrough')}
        onClick={() => execCommand('strikethrough')}
        title="Strikethrough"
      />
      <div className="mx-1 h-5 w-px bg-border" />
      <ToolbarButton
        icon={<Link className="size-4" />}
        onClick={handleLink}
        title="Add Link"
      />
      <ToolbarButton
        icon={<Unlink className="size-4" />}
        onClick={handleUnlink}
        title="Remove Link"
      />
      <div className="mx-1 h-5 w-px bg-border" />
      <ToolbarButton
        icon={<Highlighter className="size-4" />}
        onClick={handleHighlight}
        title="Highlight"
      />
    </div>
  )
}

interface ToolbarButtonProps {
  icon: React.ReactNode
  isActive?: boolean
  onClick: () => void
  title: string
}

function ToolbarButton({ icon, isActive, onClick, title }: ToolbarButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={cn(
        "size-8",
        isActive && "bg-accent text-accent-foreground"
      )}
      onClick={onClick}
      title={title}
    >
      {icon}
    </Button>
  )
}

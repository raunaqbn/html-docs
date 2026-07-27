'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ClipboardPaste,
  Columns3,
  Copy,
  Highlighter,
  Merge,
  MessageSquare,
  Palette,
  Rows3,
  Scissors,
  Split,
  Table2,
  Trash2,
  Wand2,
} from 'lucide-react'
import type {
  TableCommand,
  TableContext,
} from '../runtime/table-operations'

interface ContextMenuProps {
  x: number
  y: number
  onClose: () => void
  onComment: () => void
  onRefine?: () => void
  /** Highlight the current selection (author-attributed). Omitted in read-only. */
  onHighlight?: () => void
  hasSelection: boolean
  tableContext?: TableContext
  onTableCommand?: (command: TableCommand, value?: string) => boolean
  onDeleteTable?: () => void
}

function MenuItem({
  onClick,
  disabled,
  icon: Icon,
  label,
  shortcut,
}: {
  onClick: () => void
  disabled?: boolean
  icon: React.ElementType
  label: string
  shortcut?: string
}) {
  return (
    <button
      onMouseDown={(event) => {
        // Keep focus in the editor so Cmd/Ctrl+Z continues to reach the
        // structural undo handler after a context-menu command.
        event.preventDefault()
      }}
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
    >
      <Icon className="size-4 text-muted-foreground" />
      <span className="flex-1 text-left text-foreground">{label}</span>
      {shortcut && (
        <span className="text-xs text-muted-foreground font-mono">
          {shortcut}
        </span>
      )}
    </button>
  )
}

export function ContextMenu({
  x,
  y,
  onClose,
  onComment,
  onRefine,
  onHighlight,
  hasSelection,
  tableContext,
  onTableCommand,
  onDeleteTable,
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

    // Cross-document dismiss: when the editor renders the doc inside an
    // iframe (the new default), clicks inside the iframe never reach our
    // parent-document mousedown listener, so the menu would stay open
    // forever. The iframe bootstrap broadcasts every mousedown via
    // postMessage with this token; close the menu when we see one.
    const handleIframeMousedown = (e: MessageEvent) => {
      const data = e.data as Record<string, unknown> | null
      if (
        data &&
        data.__token === '__html_docs_iframe_v1__' &&
        data.type === 'editor:iframeMousedown'
      ) {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('message', handleIframeMousedown)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('message', handleIframeMousedown)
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

  const runTableCommand = (command: TableCommand, value?: string) => {
    const changed = onTableCommand?.(command, value)
    if (changed) onClose()
  }

  return (
    <div
      ref={menuRef}
      className="fixed z-[9999] max-h-[80vh] min-w-[240px] overflow-y-auto rounded-lg border bg-card p-1.5 shadow-lg"
      style={{ 
        left: position.x, 
        top: position.y,
        borderColor: 'var(--border)'
      }}
    >
      {tableContext && onTableCommand && (
        <>
          <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
            <MenuItem
              onClick={() => runTableCommand('insertRowAbove')}
              icon={ArrowUp}
              label="Insert row above"
            />
            <MenuItem
              onClick={() => runTableCommand('insertRowBelow')}
              icon={ArrowDown}
              label="Insert row below"
            />
            <MenuItem
              onClick={() => runTableCommand('insertColumnLeft')}
              icon={ArrowLeft}
              label="Insert column left"
            />
            <MenuItem
              onClick={() => runTableCommand('insertColumnRight')}
              icon={ArrowRight}
              label="Insert column right"
            />
          </div>

          <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
            <MenuItem
              onClick={() => runTableCommand('moveRowUp')}
              disabled={tableContext.hasMergedCells || tableContext.rowIndex === 0}
              icon={ArrowUp}
              label="Move row up"
            />
            <MenuItem
              onClick={() => runTableCommand('moveRowDown')}
              disabled={
                tableContext.hasMergedCells ||
                tableContext.rowIndex >= tableContext.rowCount - 1
              }
              icon={ArrowDown}
              label="Move row down"
            />
            <MenuItem
              onClick={() => runTableCommand('moveColumnLeft')}
              disabled={
                tableContext.hasMergedCells || tableContext.columnIndex === 0
              }
              icon={ArrowLeft}
              label="Move column left"
            />
            <MenuItem
              onClick={() => runTableCommand('moveColumnRight')}
              disabled={
                tableContext.hasMergedCells ||
                tableContext.columnIndex >= tableContext.columnCount - 1
              }
              icon={ArrowRight}
              label="Move column right"
            />
          </div>

          <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
            <MenuItem
              onClick={() => runTableCommand('mergeCells')}
              disabled={!tableContext.canMerge}
              icon={Merge}
              label="Merge selected cells"
            />
            <MenuItem
              onClick={() => runTableCommand('unmergeCell')}
              disabled={!tableContext.isMerged}
              icon={Split}
              label="Unmerge cell"
            />
            <MenuItem
              onClick={() => runTableCommand('distributeRows')}
              icon={Rows3}
              label="Distribute rows"
            />
            <MenuItem
              onClick={() => runTableCommand('distributeColumns')}
              icon={Columns3}
              label="Distribute columns"
            />
            <MenuItem
              onClick={() => runTableCommand('toggleHeaderRow')}
              icon={Table2}
              label="Toggle header row"
            />
            <MenuItem
              onClick={() => {
                const color = window.prompt(
                  'Cell background color',
                  '#f1f1ef',
                )
                if (color?.trim()) {
                  runTableCommand('setCellBackground', color.trim())
                }
              }}
              icon={Palette}
              label="Cell background…"
            />
            <MenuItem
              onClick={() => runTableCommand('alignTop')}
              icon={ArrowUp}
              label="Align cell content top"
            />
            <MenuItem
              onClick={() => runTableCommand('alignMiddle')}
              icon={Rows3}
              label="Align cell content middle"
            />
            <MenuItem
              onClick={() => runTableCommand('alignBottom')}
              icon={ArrowDown}
              label="Align cell content bottom"
            />
          </div>

          <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
            <MenuItem
              onClick={() => runTableCommand('deleteRow')}
              disabled={tableContext.rowCount <= 1}
              icon={Trash2}
              label="Delete row"
            />
            <MenuItem
              onClick={() => runTableCommand('deleteColumn')}
              disabled={tableContext.columnCount <= 1}
              icon={Trash2}
              label="Delete column"
            />
            {onDeleteTable && (
              <MenuItem
                onClick={() => {
                  onDeleteTable()
                  onClose()
                }}
                icon={Trash2}
                label="Delete table"
              />
            )}
          </div>
        </>
      )}

      {/* Edit actions */}
      <div className="pb-1.5 mb-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
        <MenuItem onClick={handleCut} disabled={!hasSelection} icon={Scissors} label="Cut" shortcut="⌘X" />
        <MenuItem onClick={handleCopy} disabled={!hasSelection} icon={Copy} label="Copy" shortcut="⌘C" />
        <MenuItem onClick={handlePaste} icon={ClipboardPaste} label="Paste" shortcut="⌘V" />
      </div>

      {/* Comment & Refine */}
      <div>
        <MenuItem
          onClick={() => { onComment(); onClose() }}
          disabled={!hasSelection}
          icon={MessageSquare}
          label="Comment"
          shortcut="⌘⌥M"
        />
        {onHighlight && (
          <MenuItem
            onClick={() => { onHighlight(); onClose() }}
            disabled={!hasSelection}
            icon={Highlighter}
            label="Highlight"
          />
        )}
        {onRefine && (
          <MenuItem
            onClick={() => { onRefine(); onClose() }}
            icon={Wand2}
            label="Refine with AI"
          />
        )}
      </div>

    </div>
  )
}

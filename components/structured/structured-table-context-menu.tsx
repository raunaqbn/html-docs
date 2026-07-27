'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Columns3,
  Merge,
  Rows3,
  Split,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
} from 'lucide-react'
import {
  canRunStructuredTableCommand,
  runStructuredTableCommand,
  type StructuredTableCommand,
} from '@html-docs/editor/structured/table-commands'

interface StructuredTableContextMenuProps {
  editor: Editor
  x: number
  y: number
  onClose: () => void
}

interface MenuItemProps {
  editor: Editor
  command: StructuredTableCommand
  label: string
  icon: React.ElementType
  destructive?: boolean
  onClose: () => void
}

function MenuItem({
  editor,
  command,
  label,
  icon: Icon,
  destructive = false,
  onClose,
}: MenuItemProps) {
  const disabled = !canRunStructuredTableCommand(editor, command)
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      data-destructive={destructive || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        if (runStructuredTableCommand(editor, command)) onClose()
      }}
    >
      <Icon />
      <span>{label}</span>
    </button>
  )
}

export function StructuredTableContextMenu({
  editor,
  x,
  y,
  onClose,
}: StructuredTableContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y })

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const bounds = menu.getBoundingClientRect()
    setPosition({
      x: Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8)),
      y: Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8)),
    })
  }, [x, y])

  useEffect(() => {
    const closeIfOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose()
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const closeOnViewportChange = () => onClose()
    document.addEventListener('mousedown', closeIfOutside)
    document.addEventListener('keydown', closeOnEscape)
    window.addEventListener('resize', closeOnViewportChange)
    window.addEventListener('scroll', closeOnViewportChange, true)
    return () => {
      document.removeEventListener('mousedown', closeIfOutside)
      document.removeEventListener('keydown', closeOnEscape)
      window.removeEventListener('resize', closeOnViewportChange)
      window.removeEventListener('scroll', closeOnViewportChange, true)
    }
  }, [onClose])

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Table actions"
      className="structured-table-context-menu"
      style={{ left: position.x, top: position.y }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div>
        <MenuItem
          editor={editor}
          command="addRowBefore"
          label="Insert row above"
          icon={ArrowUp}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="addRowAfter"
          label="Insert row below"
          icon={ArrowDown}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="addColumnBefore"
          label="Insert column left"
          icon={ArrowLeft}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="addColumnAfter"
          label="Insert column right"
          icon={ArrowRight}
          onClose={onClose}
        />
      </div>

      <div>
        <MenuItem
          editor={editor}
          command="mergeCells"
          label="Merge selected cells"
          icon={Merge}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="splitCell"
          label="Split cell"
          icon={Split}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="toggleHeaderRow"
          label="Toggle header row"
          icon={TableRowsSplit}
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="toggleHeaderColumn"
          label="Toggle header column"
          icon={TableColumnsSplit}
          onClose={onClose}
        />
      </div>

      <div>
        <MenuItem
          editor={editor}
          command="deleteRow"
          label="Delete row"
          icon={Rows3}
          destructive
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="deleteColumn"
          label="Delete column"
          icon={Columns3}
          destructive
          onClose={onClose}
        />
        <MenuItem
          editor={editor}
          command="deleteTable"
          label="Delete table"
          icon={Trash2}
          destructive
          onClose={onClose}
        />
      </div>
    </div>
  )
}

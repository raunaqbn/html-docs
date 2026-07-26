'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Copy as CopyIcon,
  MessageSquare,
  Plus,
  Replace,
  Trash2,
  Wand2,
  Code2,
} from 'lucide-react'
import { BlockTypePicker } from './block-type-picker'
import type { BlockType } from './block-types'

interface BlockMenuProps {
  /** Anchor — the BlockControls "⋮" button rect. Menu opens to its right. */
  anchorRect: { top: number; left: number; width: number; height: number }
  onClose: () => void
  onTurnInto: (type: BlockType) => void
  onDuplicate: () => void
  onDelete: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onAddBlockBelow?: () => void
  onComment?: () => void
  onRefine?: () => void
  /** Present only for atomic HTML / SVG regions. */
  onEditHtml?: () => void
  /** Atomic blocks cannot be safely rewrapped as text/headings. */
  canTurnInto?: boolean
  /** Disable Move ↑ when the block is already at the top. */
  canMoveUp?: boolean
  canMoveDown?: boolean
}

type View = 'main' | 'turn-into'

/**
 * Popover triggered by clicking the "⋮" button on BlockControls.
 *
 * Two views:
 *   • main: Turn into ▸, Duplicate, Move ↑, Move ↓, Delete
 *   • turn-into: full block-type picker
 *
 * Dismisses on outside click and Escape.
 */
export function BlockMenu({
  anchorRect,
  onClose,
  onTurnInto,
  onDuplicate,
  onDelete,
  onMoveUp,
  onMoveDown,
  onAddBlockBelow,
  onComment,
  onRefine,
  onEditHtml,
  canTurnInto = true,
  canMoveUp = true,
  canMoveDown = true,
}: BlockMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>('main')
  const [position, setPosition] = useState({
    top: anchorRect.top,
    left: anchorRect.left + anchorRect.width + 8,
  })

  // Clamp inside viewport once we know our own size.
  useEffect(() => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    let { top, left } = position
    if (left + r.width > vw - 8) {
      left = Math.max(8, anchorRect.left - r.width - 8)
    }
    if (top + r.height > vh - 8) {
      top = Math.max(8, vh - r.height - 8)
    }
    if (top !== position.top || left !== position.left) {
      setPosition({ top, left })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  // Outside-click + Escape dismissal.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (view === 'turn-into') setView('main')
        else onClose()
      }
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose, view])

  return (
    <div
      ref={ref}
      className="fixed z-[9999] w-64 overflow-hidden rounded-lg border bg-card shadow-xl"
      style={{ top: position.top, left: position.left, borderColor: 'var(--border)' }}
    >
      {view === 'main' ? (
        <div className="py-1">
          {onAddBlockBelow && (
            <MenuItem icon={Plus} label="Add block below" onClick={onAddBlockBelow} />
          )}
          {onComment && (
            <MenuItem icon={MessageSquare} label="Comment" onClick={onComment} />
          )}
          {onRefine && (
            <MenuItem icon={Wand2} label="Refine with AI" onClick={onRefine} />
          )}
          {onEditHtml && (
            <MenuItem icon={Code2} label="Edit HTML / SVG" onClick={onEditHtml} />
          )}
          <Divider />
          {canTurnInto && (
            <MenuItem
              icon={Replace}
              label="Turn into"
              chevron
              onClick={() => setView('turn-into')}
            />
          )}
          <MenuItem icon={CopyIcon} label="Duplicate" shortcut="⌘D" onClick={onDuplicate} />
          <MenuItem
            icon={ArrowUp}
            label="Move up"
            shortcut="⌘⇧↑"
            disabled={!canMoveUp}
            onClick={onMoveUp}
          />
          <MenuItem
            icon={ArrowDown}
            label="Move down"
            shortcut="⌘⇧↓"
            disabled={!canMoveDown}
            onClick={onMoveDown}
          />
          <Divider />
          <MenuItem
            icon={Trash2}
            label="Delete"
            shortcut="⌫"
            destructive
            onClick={onDelete}
          />
        </div>
      ) : (
        <div>
          <button
            onClick={() => setView('main')}
            className="flex w-full items-center gap-2 border-b px-3 py-2 text-sm text-muted-foreground hover:bg-muted/40"
            style={{ borderColor: 'var(--border)' }}
          >
            <ArrowLeft className="size-3.5" />
            Back
          </button>
          <BlockTypePicker
            heading="Turn into"
            compact
            onSelect={(t) => onTurnInto(t)}
            onClose={onClose}
          />
        </div>
      )}
    </div>
  )
}

function Divider() {
  return <div className="my-1 h-px" style={{ background: 'var(--border)' }} />
}

interface MenuItemProps {
  icon: React.ElementType
  label: string
  shortcut?: string
  chevron?: boolean
  destructive?: boolean
  disabled?: boolean
  onClick: () => void
}

function MenuItem({
  icon: Icon,
  label,
  shortcut,
  chevron,
  destructive,
  disabled,
  onClick,
}: MenuItemProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={
        'flex w-full items-center gap-3 px-3 py-2 text-sm transition-colors ' +
        (disabled
          ? 'cursor-not-allowed opacity-40 '
          : destructive
            ? 'cursor-pointer text-destructive hover:bg-destructive/10 '
            : 'cursor-pointer text-foreground hover:bg-muted/60 ')
      }
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="flex-1 text-left">{label}</span>
      {shortcut && (
        <span className="font-mono text-[11px] text-muted-foreground">{shortcut}</span>
      )}
      {chevron && <span className="text-muted-foreground">›</span>}
    </button>
  )
}

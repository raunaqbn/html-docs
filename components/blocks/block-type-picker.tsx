'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { BLOCK_TYPES, filterBlockTypes, type BlockType } from './block-types'

interface BlockTypePickerProps {
  /**
   * Initial query for filtering. Slash command passes the text the user
   * typed after `/`; the block-menu's "Turn into" view passes ''.
   */
  initialQuery?: string
  /** Live updates from the slash command's caret tracker. Optional. */
  query?: string
  /** Called when the user picks a type. */
  onSelect: (type: BlockType) => void
  /** Called on Escape or click-outside. The parent owns dismissal. */
  onClose: () => void
  /**
   * Show a small heading above the list. Used by the "Turn into"
   * sub-menu inside BlockMenu; slash menu passes undefined.
   */
  heading?: string
  /** Compact variant — used inside BlockMenu where space is tight. */
  compact?: boolean
}

/**
 * Vertical filterable list of block types. Used by both the slash command
 * popover and the "Turn into" sub-view inside the block menu.
 *
 * Keyboard navigation: ↑/↓ to move selection, Enter to pick, Escape to
 * close. Mouse hover also moves the selected index so the keyboard +
 * mouse modes don't disagree.
 */
export function BlockTypePicker({
  initialQuery,
  query: controlledQuery,
  onSelect,
  onClose,
  heading,
  compact = false,
}: BlockTypePickerProps) {
  const query = controlledQuery ?? initialQuery ?? ''
  const filtered = useMemo(() => {
    const all = filterBlockTypes(query)
    // "Turn into" mode (compact + heading) hides block types that don't
    // make sense as conversions — e.g. tables, which are multi-cell
    // structures that can't be meaningfully created from a single region.
    return heading ? all.filter((bt) => !bt.noConvert) : all
  }, [query, heading])
  const [activeIdx, setActiveIdx] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  // Reset selection to the top whenever the filtered set changes — so a
  // user typing a query doesn't end up on a stale highlight that points
  // to a now-hidden item.
  useEffect(() => {
    setActiveIdx(0)
  }, [query])

  // Scroll the active item into view as ↑/↓ moves it.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLButtonElement>(
      `[data-pick-idx="${activeIdx}"]`,
    )
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx])

  // Keyboard. Attached at document level (capture) so it works even
  // when the picker isn't focused — the user is still typing in the
  // contenteditable. Escape / Enter / arrows are intercepted, all
  // other keys pass through to the editor.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (filtered.length === 0) return
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveIdx((i) => (i + 1) % filtered.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        e.stopPropagation()
        onSelect(filtered[activeIdx])
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    document.addEventListener('keydown', handler, true)
    return () => document.removeEventListener('keydown', handler, true)
  }, [filtered, activeIdx, onSelect, onClose])

  return (
    <div className="flex flex-col">
      {heading && (
        <p className="px-3 pt-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {heading}
        </p>
      )}
      {filtered.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">
          No matching blocks
        </p>
      ) : (
        <div ref={listRef} className={compact ? 'max-h-72 overflow-y-auto' : 'max-h-96 overflow-y-auto'}>
          {filtered.map((bt, idx) => (
            <button
              key={bt.id}
              data-pick-idx={idx}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => onSelect(bt)}
              className={
                'flex w-full items-center gap-3 px-3 py-2 text-left transition-colors ' +
                (idx === activeIdx ? 'bg-accent/10' : 'hover:bg-muted/60')
              }
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded bg-muted/60 text-sm font-semibold">
                {bt.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">
                  {bt.label}
                </span>
                {!compact && (
                  <span className="block truncate text-xs text-muted-foreground">
                    {bt.description}
                  </span>
                )}
              </span>
              {bt.shortcut && (
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                  {bt.shortcut}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {!compact && (
        <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
          {BLOCK_TYPES.length} block types
        </p>
      )}
    </div>
  )
}

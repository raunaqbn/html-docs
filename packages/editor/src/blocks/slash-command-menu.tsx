'use client'

import { useEffect, useRef, useState } from 'react'
import { BlockTypePicker } from './block-type-picker'
import type { BlockType } from './block-types'

interface SlashCommandMenuProps {
  /** Caret position in viewport coords — where the "/" was typed. */
  caretRect: { top: number; left: number; height: number }
  /**
   * Live query — the text typed after "/". Empty when freshly opened.
   * Updated by the trigger hook as the user keeps typing.
   */
  query: string
  onSelect: (type: BlockType) => void
  onClose: () => void
}

/**
 * Slash command popover. Shows the BlockTypePicker filtered by `query`.
 *
 * Position: opens just BELOW the caret if there's room, otherwise above.
 * Width is fixed (288px) so the menu stays scannable; consumer doesn't
 * need to size it.
 */
export function SlashCommandMenu({
  caretRect,
  query,
  onSelect,
  onClose,
}: SlashCommandMenuProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState(() => ({
    top: caretRect.top + caretRect.height + 4,
    left: caretRect.left,
  }))

  // Re-position once we know our own size + viewport bounds.
  useEffect(() => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    let top = caretRect.top + caretRect.height + 4
    let left = caretRect.left
    // If the menu would go off the bottom, flip above the caret.
    if (top + r.height > vh - 8) {
      top = Math.max(8, caretRect.top - r.height - 4)
    }
    // Clamp horizontally.
    if (left + r.width > vw - 8) {
      left = Math.max(8, vw - r.width - 8)
    }
    setPosition({ top, left })
  }, [caretRect])

  // Outside-click dismissal. Escape is handled inside BlockTypePicker.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [onClose])

  return (
    <div
      ref={ref}
      className="fixed z-[9999] w-72 overflow-hidden rounded-lg border bg-card shadow-xl"
      style={{ top: position.top, left: position.left, borderColor: 'var(--border)' }}
    >
      <BlockTypePicker
        query={query}
        onSelect={onSelect}
        onClose={onClose}
      />
    </div>
  )
}

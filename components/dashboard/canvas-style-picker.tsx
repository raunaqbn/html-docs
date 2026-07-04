'use client'

import { useEffect, useState, type ReactNode } from 'react'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { getLastCanvasStyle, type CanvasStyle } from '@/lib/canvas-style'

/**
 * Notion-vs-Docs canvas chooser for new blank documents. Controlled
 * popover anchored to the "Empty page" hero card; the last-picked style
 * (localStorage) gets the highlight ring so Enter/click on the familiar
 * option is one gesture.
 */
export function CanvasStylePicker({
  open,
  onOpenChange,
  onSelect,
  disabled,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (style: CanvasStyle) => void
  disabled?: boolean
  children: ReactNode
}) {
  const [remembered, setRemembered] = useState<CanvasStyle>('notion')
  useEffect(() => {
    if (open) setRemembered(getLastCanvasStyle())
  }, [open])

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {/* The anchor div takes the trigger card's grid slot; display:grid
          makes the card stretch to fill it exactly like an unwrapped
          grid item. */}
      <PopoverAnchor className="grid">{children}</PopoverAnchor>
      <PopoverContent align="start" sideOffset={8} className="w-auto p-3">
        <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Canvas style
        </p>
        <div className="flex gap-2.5">
          <StyleOption
            label="Notion style"
            caption="cozy canvas"
            selected={remembered === 'notion'}
            disabled={disabled}
            onClick={() => onSelect('notion')}
            thumb={<NotionThumb />}
          />
          <StyleOption
            label="Docs style"
            caption="white paper sheet"
            selected={remembered === 'gdoc'}
            disabled={disabled}
            onClick={() => onSelect('gdoc')}
            thumb={<DocsThumb />}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function StyleOption({
  label,
  caption,
  selected,
  disabled,
  onClick,
  thumb,
}: {
  label: string
  caption: string
  selected: boolean
  disabled?: boolean
  onClick: () => void
  thumb: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      autoFocus={selected}
      className={`flex w-[124px] flex-col items-start gap-2 rounded-lg border p-2 text-left transition-colors hover:border-accent/50 disabled:cursor-not-allowed disabled:opacity-60 ${
        selected ? 'border-accent ring-1 ring-accent' : 'border-border'
      }`}
    >
      {thumb}
      <div className="px-0.5">
        <div className="text-xs font-semibold">{label}</div>
        <div className="font-mono text-[10px] text-muted-foreground">
          {caption}
        </div>
      </div>
    </button>
  )
}

/* Pure-CSS mini previews — no images. */

function NotionThumb() {
  return (
    <div
      className="flex h-[84px] w-full flex-col gap-1.5 rounded-md px-3 pt-3"
      style={{ background: '#faf9f5', border: '1px solid #eceae3' }}
    >
      <div className="h-2 w-3/5 rounded-sm" style={{ background: '#3d3a33' }} />
      <div className="h-1 w-full rounded-sm" style={{ background: '#d8d5cc' }} />
      <div className="h-1 w-full rounded-sm" style={{ background: '#d8d5cc' }} />
      <div className="h-1 w-4/5 rounded-sm" style={{ background: '#d8d5cc' }} />
      <div
        className="mt-1 h-3 w-full rounded-sm"
        style={{ background: '#f4e9d4', borderLeft: '2px solid #c96442' }}
      />
    </div>
  )
}

function DocsThumb() {
  return (
    <div
      className="flex h-[84px] w-full items-start justify-center rounded-md pt-2.5"
      style={{ background: '#f8f9fa', border: '1px solid #e8eaed' }}
    >
      <div
        className="flex h-full w-3/4 flex-col gap-1.5 rounded-t-sm bg-white px-2.5 pt-2.5"
        style={{ boxShadow: '0 1px 3px rgba(60,64,67,0.25)' }}
      >
        <div className="h-1.5 w-2/3 rounded-sm" style={{ background: '#202124' }} />
        <div className="h-1 w-full rounded-sm" style={{ background: '#dadce0' }} />
        <div className="h-1 w-full rounded-sm" style={{ background: '#dadce0' }} />
        <div className="h-1 w-1/2 rounded-sm" style={{ background: '#1155cc' }} />
        <div className="h-1 w-4/5 rounded-sm" style={{ background: '#dadce0' }} />
      </div>
    </div>
  )
}

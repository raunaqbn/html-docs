'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { layoutCommentRail } from '@/lib/comment-rail-layout'

type FloatingCommentItem = {
  id: string
  /** Anchor position within the editor canvas. */
  anchorTop: number | null
  content: ReactNode
}

// The rail starts 12px below the canvas, with 56px reserved for its header.
const ANCHOR_OFFSET = 12 + 56
const BOTTOM_INSET = 12

export function FloatingCommentList({
  items,
  activeId,
}: {
  items: FloatingCommentItem[]
  activeId?: string | null
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const itemIds = items.map((item) => item.id).join('|')

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const observer = new ResizeObserver((entries) => {
      const updates: Record<string, number> = {}
      for (const { target } of entries) {
        if (target === list) {
          setViewportHeight(list.clientHeight - BOTTOM_INSET)
        } else {
          const id = (target as HTMLElement).dataset.floatingCommentId
          if (id) updates[id] = Math.ceil(target.getBoundingClientRect().height)
        }
      }
      setHeights((previous) => Object.entries(updates).some(([id, height]) => previous[id] !== height)
        ? { ...previous, ...updates }
        : previous)
    })
    observer.observe(list)
    list.querySelectorAll('[data-floating-comment-id]').forEach((card) => observer.observe(card))
    return () => observer.disconnect()
  }, [itemIds])

  // Selecting a highlight reveals its thread without scrolling the document
  // or continuously pulling the rail back while someone reads other threads.
  useEffect(() => {
    if (!activeId) return
    const frame = requestAnimationFrame(() => {
      const list = listRef.current
      const card = Array.from(list?.querySelectorAll<HTMLElement>('[data-floating-comment-id]') ?? [])
        .find((element) => element.dataset.floatingCommentId === activeId)
      if (!list || !card) return
      const bounds = list.getBoundingClientRect()
      const rect = card.getBoundingClientRect()
      if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
        list.scrollTop += rect.top - bounds.top
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [activeId, itemIds])

  const layout = layoutCommentRail(items.map((item) => ({
    id: item.id,
    anchorTop: item.anchorTop == null ? null : item.anchorTop - ANCHOR_OFFSET,
    height: heights[item.id] ?? 128,
  })), viewportHeight)
  const contentById = new Map(items.map((item) => [item.id, item.content]))

  return (
    <div
      ref={listRef}
      role="region"
      aria-label="Comment threads"
      tabIndex={0}
      className="pointer-events-auto absolute inset-x-0 bottom-0 top-14 -mx-1 overflow-y-auto overscroll-contain px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
    >
      <div className="flex flex-col gap-3 pb-3">
        {layout.map(({ id, spaceBefore }) => (
          <div
            key={id}
            data-floating-comment-id={id}
            className="relative shrink-0"
            style={{ marginTop: spaceBefore }}
          >
            {contentById.get(id)}
          </div>
        ))}
      </div>
    </div>
  )
}

'use client'

/**
 * Drag handle that lives on the LEFT edge of a side panel and lets
 * the user widen / narrow it by dragging. Width is reported back to
 * the parent via `onWidthChange` so the parent can persist (e.g. to
 * localStorage) and rerender the panel at the new width.
 *
 * Why a custom 40-line component instead of `react-resizable-panels`:
 * the existing layout is `<editor flex-1> + <conditional aside>`. A
 * PanelGroup would force us to always render both children even when
 * no side panel is open, which means restructuring the entire viewer
 * layout. A drag handle is a one-component drop-in.
 *
 * Hidden on mobile via `hidden sm:block` — mobile keeps the existing
 * full-screen overlay behavior.
 */

import { useCallback, useEffect, useRef } from 'react'

const MIN_WIDTH = 320
const MAX_WIDTH = 720

interface SidePanelResizerProps {
  width: number
  onWidthChange: (next: number) => void
}

export function SidePanelResizer({ width, onWidthChange }: SidePanelResizerProps) {
  const draggingRef = useRef(false)
  const startXRef = useRef(0)
  const startWidthRef = useRef(0)

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!draggingRef.current) return
      // Panel sits on the right edge; dragging LEFT (negative dx)
      // should make it WIDER. So subtract dx from the start width.
      const dx = e.clientX - startXRef.current
      const next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, startWidthRef.current - dx))
      onWidthChange(next)
    },
    [onWidthChange],
  )

  const stopDragging = useCallback(() => {
    if (!draggingRef.current) return
    draggingRef.current = false
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [])

  useEffect(() => {
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', stopDragging)
    window.addEventListener('blur', stopDragging)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', stopDragging)
      window.removeEventListener('blur', stopDragging)
    }
  }, [onMouseMove, stopDragging])

  const onMouseDown = (e: React.MouseEvent) => {
    e.preventDefault()
    draggingRef.current = true
    startXRef.current = e.clientX
    startWidthRef.current = width
    // While dragging, lock the body cursor + suppress text selection
    // so the user doesn't accidentally paint the doc as they drag.
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      onMouseDown={onMouseDown}
      className="hidden sm:block absolute left-0 top-0 z-20 h-full w-1.5 -ml-0.5 cursor-col-resize bg-transparent hover:bg-accent/40 transition-colors"
    />
  )
}

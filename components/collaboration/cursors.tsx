"use client"

import { useOthers, useUpdateMyPresence } from "@/liveblocks.config"
import { useEffect, useCallback, useRef } from "react"

interface CursorProps {
  x: number
  y: number
  name: string
  color: string
}

function Cursor({ x, y, name, color }: CursorProps) {
  return (
    <div
      className="pointer-events-none fixed z-50 transition-transform duration-75"
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      {/* Cursor SVG */}
      <svg
        width="24"
        height="36"
        viewBox="0 0 24 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M5.65376 12.3673H5.46026L5.31717 12.4976L0.500002 16.8829L0.500002 1.19841L11.7841 12.3673H5.65376Z"
          fill={color}
          stroke="white"
          strokeWidth="1"
        />
      </svg>
      {/* Name label */}
      <div
        className="absolute left-4 top-4 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-white shadow-sm"
        style={{ backgroundColor: color }}
      >
        {name}
      </div>
    </div>
  )
}

export function Cursors() {
  const others = useOthers()

  return (
    <>
      {others.map(({ connectionId, presence, info }) => {
        if (!presence?.cursor) return null

        return (
          <Cursor
            key={connectionId}
            x={presence.cursor.x}
            y={presence.cursor.y}
            name={info.name}
            color={info.color}
          />
        )
      })}
    </>
  )
}

interface CursorTrackerProps {
  containerRef: React.RefObject<HTMLElement | null>
}

// Cap presence broadcasts to ~20 frames per second. Pointermove fires
// 60–120 times a second natively; broadcasting every one floods every
// peer with WebSocket messages that each trigger React reconciliation.
// 50ms is smooth enough for cursor display and dramatically reduces the
// `'message' handler took 1000ms` violations that show up at scale.
const CURSOR_BROADCAST_INTERVAL_MS = 50

export function useCursorTracking(containerRef: React.RefObject<HTMLElement | null>) {
  const updateMyPresence = useUpdateMyPresence()
  // `lastBroadcastRef` holds the timestamp of the last update we actually
  // sent. `pendingRef` holds the latest unsent coords so we can flush on
  // the trailing edge — without it the cursor visibly stutters when the
  // user stops moving exactly between broadcast intervals.
  const lastBroadcastRef = useRef(0)
  const pendingRef = useRef<{ x: number; y: number } | null>(null)
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      const x = event.clientX
      const y = event.clientY
      const now = performance.now()
      const elapsed = now - lastBroadcastRef.current

      if (elapsed >= CURSOR_BROADCAST_INTERVAL_MS) {
        lastBroadcastRef.current = now
        pendingRef.current = null
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current)
          flushTimerRef.current = null
        }
        updateMyPresence({ cursor: { x, y } })
        return
      }

      // Within throttle window — stash the latest coords and schedule a
      // single trailing-edge broadcast so we don't drop the user's final
      // resting position.
      pendingRef.current = { x, y }
      if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = null
          if (pendingRef.current) {
            lastBroadcastRef.current = performance.now()
            updateMyPresence({ cursor: pendingRef.current })
            pendingRef.current = null
          }
        }, CURSOR_BROADCAST_INTERVAL_MS - elapsed)
      }
    },
    [updateMyPresence]
  )

  const handlePointerLeave = useCallback(() => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current)
      flushTimerRef.current = null
    }
    pendingRef.current = null
    updateMyPresence({ cursor: null })
  }, [updateMyPresence])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    container.addEventListener("pointermove", handlePointerMove)
    container.addEventListener("pointerleave", handlePointerLeave)

    return () => {
      container.removeEventListener("pointermove", handlePointerMove)
      container.removeEventListener("pointerleave", handlePointerLeave)
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current)
        flushTimerRef.current = null
      }
    }
  }, [containerRef, handlePointerMove, handlePointerLeave])
}

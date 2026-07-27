"use client"

import { useEffect, useRef, useState } from "react"
import type { CursorMap, OnlinePeer } from "@/hooks/use-supabase-presence"
import { DocsmithPaperclipMark } from "@/components/docsmith/docsmith-character"

function CursorSvg({ color }: { color: string }) {
  return (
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
  )
}

interface SupabaseCursorLayerProps {
  online: OnlinePeer[]
  cursorsRef: React.MutableRefObject<CursorMap>
  scrollRef: React.RefObject<HTMLDivElement | null>
  sendCursor: (cursor: { x: number; y: number } | null) => void
  selfId: string
  enabled: boolean
}

/**
 * Renders remote cursors over the document and tracks the local pointer.
 *
 * Coordinates are content-space: relative to the scroll container's content
 * origin (clientX − rect.left + scrollLeft), so a cursor pinned to a given
 * paragraph appears in the same place for every viewer regardless of their
 * scroll position or viewport size. This layer is mounted INSIDE the scroll
 * container (a positioned ancestor), so its absolutely-positioned children
 * scroll with the content automatically.
 *
 * Positions are applied imperatively from cursorsRef via requestAnimationFrame
 * — the element set only changes when the online roster changes (rare), so
 * React never reconciles on cursor movement.
 */
export function SupabaseCursorLayer({
  online,
  cursorsRef,
  scrollRef,
  sendCursor,
  selfId,
  enabled,
}: SupabaseCursorLayerProps) {
  const elRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())
  const labelRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())
  const selectionRefs = useRef<Map<string, HTMLDivElement | null>>(new Map())

  // Track local pointer → broadcast content-space position.
  useEffect(() => {
    if (!enabled) return
    const el = scrollRef.current
    if (!el) return

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      sendCursor({
        x: e.clientX - r.left + el.scrollLeft,
        y: e.clientY - r.top + el.scrollTop,
      })
    }
    const onLeave = () => sendCursor(null)

    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerleave", onLeave)
    return () => {
      el.removeEventListener("pointermove", onMove)
      el.removeEventListener("pointerleave", onLeave)
      sendCursor(null)
    }
  }, [enabled, scrollRef, sendCursor])

  // Animate remote cursors from the ref (no re-render on movement).
  useEffect(() => {
    if (!enabled) return
    let raf = 0
    const loop = () => {
      elRefs.current.forEach((node, uid) => {
        if (!node) return
        const c = cursorsRef.current.get(uid)
        if (c) {
          node.style.display = "block"
          node.style.transform = `translate(${c.x}px, ${c.y}px)`
          const label = labelRefs.current.get(uid)
          if (label && uid.startsWith("docsmith:")) {
            label.textContent = c.activity
              ? `Docsmith · ${c.activity}`
              : "Docsmith"
            label.style.backgroundColor =
              c.phase === "complete"
                ? "#059669"
                : c.phase === "error"
                  ? "#dc2626"
                  : "#2876d2"
            label.style.transform =
              c.phase === "syncing" || c.phase === "complete"
                ? "translateX(calc(-100% - 12px))"
                : ""
          }
          const selection = selectionRefs.current.get(uid)
          if (selection && uid.startsWith("docsmith:")) {
            const rects = c.selectionRects || []
            const signature = JSON.stringify(rects)
            if (selection.dataset.signature !== signature) {
              selection.dataset.signature = signature
              selection.replaceChildren(
                ...rects.map((rect) => {
                  const highlight = document.createElement("span")
                  highlight.className =
                    "absolute rounded-[3px] bg-blue-400/25 ring-1 ring-blue-500/40"
                  highlight.style.left = `${rect.x}px`
                  highlight.style.top = `${rect.y}px`
                  highlight.style.width = `${rect.width}px`
                  highlight.style.height = `${rect.height}px`
                  return highlight
                }),
              )
            }
          }
        } else {
          node.style.display = "none"
          selectionRefs.current.get(uid)?.replaceChildren()
        }
      })
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [enabled, cursorsRef])

  if (!enabled) return null

  const peers = online.filter((p) => p.userId !== selfId)

  return (
    <div className="pointer-events-none absolute left-0 top-0 z-20" aria-hidden>
      {peers.map((p) => (
        <div key={p.userId}>
          {p.userId.startsWith("docsmith:") && (
            <div
              ref={(node) => {
                if (node) selectionRefs.current.set(p.userId, node)
                else selectionRefs.current.delete(p.userId)
              }}
              className="absolute left-0 top-0"
              data-docsmith-remote-selection
            />
          )}
          <div
            ref={(node) => {
              if (node) elRefs.current.set(p.userId, node)
              else elRefs.current.delete(p.userId)
            }}
            className="absolute left-0 top-0"
            style={{
              display: "none",
              transition: p.userId.startsWith("docsmith:")
                ? "transform 520ms cubic-bezier(.22,1,.36,1)"
                : "transform 90ms linear",
            }}
          >
            <span
              className={
                p.userId.startsWith("docsmith:")
                  ? "block origin-top-left scale-125"
                  : undefined
              }
            >
              <CursorSvg color={p.color} />
            </span>
            <div
              ref={(node) => {
                if (node) labelRefs.current.set(p.userId, node)
                else labelRefs.current.delete(p.userId)
              }}
              className="absolute left-4 top-4 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-white shadow-sm"
              style={{ backgroundColor: p.color }}
            >
              {p.name}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * One viewer avatar: their profile photo / Gravatar when available, falling
 * back to colored initials when there's no URL or the image fails to load
 * (Gravatar returns 404 for emails without an avatar, by design — see
 * lib/gravatar.ts).
 */
function PeerAvatar({ peer }: { peer: OnlinePeer }) {
  const [imgFailed, setImgFailed] = useState(false)
  const showImage = !!peer.avatarUrl && !imgFailed
  const isDocsmith = peer.userId.startsWith("docsmith:")

  return (
    <div
      title={peer.name}
      className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full text-[11px] font-medium text-white ring-2 ring-background"
      style={{ backgroundColor: peer.color }}
    >
      {isDocsmith ? (
        <span className="grid h-full w-full place-items-center bg-white">
          <DocsmithPaperclipMark className="h-6 w-5" />
        </span>
      ) : showImage ? (
        <img
          src={peer.avatarUrl!}
          alt={peer.name}
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        peer.name.slice(0, 2).toUpperCase()
      )}
    </div>
  )
}

/**
 * Stacked avatars of everyone currently viewing (excluding self) — the
 * "who's online" indicator for Supabase presence mode.
 */
export function SupabasePresenceAvatars({
  online,
  selfId,
}: {
  online: OnlinePeer[]
  selfId: string
}) {
  const peers = online.filter((p) => p.userId !== selfId)
  if (peers.length === 0) return null

  return (
    <div className="flex -space-x-2" title={`${peers.length} other ${peers.length === 1 ? "person" : "people"} here`}>
      {peers.slice(0, 5).map((p) => (
        <PeerAvatar key={p.userId} peer={p} />
      ))}
      {peers.length > 5 && (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-[11px] font-medium ring-2 ring-background">
          +{peers.length - 5}
        </div>
      )}
    </div>
  )
}

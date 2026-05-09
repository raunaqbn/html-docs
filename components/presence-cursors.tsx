"use client"

import { useOthers, useSelf } from "@/liveblocks.config"
import { memo } from "react"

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
      style={{
        transform: `translate(${x}px, ${y}px)`,
      }}
    >
      {/* Cursor SVG */}
      <svg
        width="24"
        height="36"
        viewBox="0 0 24 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-md"
      >
        <path
          d="M5.65376 12.4563L0.161655 0.929443L11.6741 6.77575L5.65376 12.4563Z"
          fill={color}
        />
      </svg>
      {/* Name label */}
      <div
        className="absolute left-4 top-4 px-2 py-1 rounded-md text-xs font-medium text-white whitespace-nowrap shadow-sm"
        style={{ backgroundColor: color }}
      >
        {name}
      </div>
    </div>
  )
}

const MemoizedCursor = memo(Cursor)

export function PresenceCursors() {
  const others = useOthers()
  
  return (
    <>
      {others.map(({ connectionId, presence, info }) => {
        if (!presence.cursor) return null
        
        return (
          <MemoizedCursor
            key={connectionId}
            x={presence.cursor.x}
            y={presence.cursor.y}
            name={info?.name || `User ${connectionId}`}
            color={info?.color || "#6366f1"}
          />
        )
      })}
    </>
  )
}

export function PresenceAvatars() {
  const others = useOthers()
  const self = useSelf()
  
  const allUsers = [
    ...(self ? [{ id: self.id, info: self.info, isSelf: true }] : []),
    ...others.map(other => ({ id: other.id, info: other.info, isSelf: false })),
  ]
  
  if (allUsers.length === 0) return null
  
  return (
    <div className="flex items-center -space-x-2">
      {allUsers.slice(0, 5).map((user, index) => (
        <div
          key={user.id}
          className="relative flex items-center justify-center w-8 h-8 rounded-full border-2 border-background text-xs font-medium text-white"
          style={{ 
            backgroundColor: user.info?.color || "#6366f1",
            zIndex: allUsers.length - index,
          }}
          title={user.isSelf ? "You" : user.info?.name}
        >
          {user.info?.name?.charAt(0).toUpperCase() || "?"}
          {user.isSelf && (
            <div className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border border-background" />
          )}
        </div>
      ))}
      {allUsers.length > 5 && (
        <div className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-background bg-muted text-xs font-medium">
          +{allUsers.length - 5}
        </div>
      )}
    </div>
  )
}

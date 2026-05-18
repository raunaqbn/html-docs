"use client"

import { useOthers } from "@/liveblocks.config"
import { cn } from "@/lib/utils"

interface AvatarProps {
  name: string
  color: string
  className?: string
}

function Avatar({ name, color, className }: AvatarProps) {
  return (
    <div
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium text-white",
        className
      )}
      style={{ backgroundColor: color }}
      title={name}
    >
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

export function Avatars() {
  const others = useOthers()

  if (others.length === 0) return null

  return (
    <div className="flex -space-x-2">
      {others.slice(0, 5).map(({ connectionId, info }) => (
        <Avatar
          key={connectionId}
          name={info.name}
          color={info.color}
          className="ring-2 ring-background"
        />
      ))}
      {others.length > 5 && (
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-medium ring-2 ring-background">
          +{others.length - 5}
        </div>
      )}
    </div>
  )
}

export function CollaboratorsList() {
  const others = useOthers()

  if (others.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">No one else is viewing this document.</p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-muted-foreground">
        {others.length} other {others.length === 1 ? "person" : "people"} online
      </h3>
      <div className="space-y-1">
        {others.map((other) => (
          <div
            key={other.id}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
          >
            <div
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: other.info.color }}
            />
            <span className="text-sm">{other.info.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

"use client"

import { useOthers, useSelf } from "@/liveblocks.config"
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
  const self = useSelf()

  if (!self) return null

  return (
    <div className="flex items-center gap-1">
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
      <Avatar
        name={self.info.name}
        color={self.info.color}
        className="ring-2 ring-primary"
      />
    </div>
  )
}

export function CollaboratorsList() {
  const others = useOthers()
  const self = useSelf()

  if (!self) return null

  const allUsers = [
    { id: self.id, info: self.info, isYou: true },
    ...others.map((other) => ({
      id: other.id,
      info: other.info,
      isYou: false,
    })),
  ]

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium text-muted-foreground">
        {allUsers.length} {allUsers.length === 1 ? "person" : "people"} editing
      </h3>
      <div className="space-y-1">
        {allUsers.map((user) => (
          <div
            key={user.id}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted"
          >
            <div
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: user.info.color }}
            />
            <span className="text-sm">
              {user.info.name}
              {user.isYou && (
                <span className="ml-1 text-muted-foreground">(you)</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

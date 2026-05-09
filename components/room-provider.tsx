"use client"

import { ReactNode } from "react"
import { RoomProvider as LiveblocksRoomProvider } from "@/liveblocks.config"
import { ClientSideSuspense } from "@liveblocks/react"
import { Spinner } from "@/components/ui/spinner"

interface RoomProviderProps {
  roomId: string
  children: ReactNode
  initialRegions?: Record<string, string>
}

export function RoomProvider({ roomId, children, initialRegions = {} }: RoomProviderProps) {
  return (
    <LiveblocksRoomProvider
      id={roomId}
      initialPresence={{
        cursor: null,
        selectedRegion: null,
        name: "",
        color: "",
      }}
      initialStorage={{
        regions: initialRegions,
      }}
    >
      <ClientSideSuspense
        fallback={
          <div className="flex items-center justify-center h-full min-h-[400px]">
            <div className="flex flex-col items-center gap-3">
              <Spinner className="h-8 w-8" />
              <p className="text-sm text-muted-foreground">Connecting to room...</p>
            </div>
          </div>
        }
      >
        {children}
      </ClientSideSuspense>
    </LiveblocksRoomProvider>
  )
}

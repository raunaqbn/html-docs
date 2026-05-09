"use client"

import { ReactNode, Suspense } from "react"
import { RoomProvider } from "@/liveblocks.config"
import { ClientSideSuspense } from "@liveblocks/react"
import { Spinner } from "@/components/ui/spinner"

interface RoomProps {
  roomId: string
  children: ReactNode
  fallback?: ReactNode
}

function LoadingFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="h-8 w-8" />
        <p className="text-sm text-muted-foreground">Connecting to room...</p>
      </div>
    </div>
  )
}

export function Room({ roomId, children, fallback }: RoomProps) {
  return (
    <RoomProvider
      id={roomId}
      initialPresence={{
        cursor: null,
        selectedRegion: null,
        name: "",
        color: "",
      }}
    >
      <Suspense fallback={fallback || <LoadingFallback />}>
        <ClientSideSuspense fallback={fallback || <LoadingFallback />}>
          {() => children}
        </ClientSideSuspense>
      </Suspense>
    </RoomProvider>
  )
}

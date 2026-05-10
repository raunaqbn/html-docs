"use client"

import { ReactNode, Suspense, useMemo } from "react"
import { LiveMap } from "@liveblocks/client"
import { RoomProvider } from "@/liveblocks.config"
import { ClientSideSuspense } from "@liveblocks/react"
import { Spinner } from "@/components/ui/spinner"

interface RoomProps {
  roomId: string
  children: ReactNode
  fallback?: ReactNode
  initialRegions?: Record<string, string>
}

function LoadingFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <Spinner className="h-6 w-6 text-accent" />
        <p className="text-sm text-muted-foreground">Loading document...</p>
      </div>
    </div>
  )
}

export function Room({ roomId, children, fallback, initialRegions = {} }: RoomProps) {
  // Create LiveMap from initial regions - memoize to avoid recreating on each render
  const initialStorage = useMemo(() => ({
    regions: new LiveMap(Object.entries(initialRegions)),
  }), []) // Empty deps - only create once on mount

  return (
    <RoomProvider
      id={roomId}
      initialPresence={{
        cursor: null,
        selectedRegion: null,
        name: "",
        color: "",
      }}
      initialStorage={initialStorage}
    >
      <Suspense fallback={fallback || <LoadingFallback />}>
        <ClientSideSuspense fallback={fallback || <LoadingFallback />}>
          {() => children}
        </ClientSideSuspense>
      </Suspense>
    </RoomProvider>
  )
}

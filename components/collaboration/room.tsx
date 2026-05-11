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

export function LoadingFallback({ title }: { title?: string }) {
  return (
    <div className="flex h-screen flex-col bg-muted">
      {/* Matches the editor header height so the content feels anchored */}
      <div className="h-[57px] shrink-0 border-b border-border bg-background" />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-xs flex-col items-center gap-5 rounded-xl border border-border bg-background px-10 py-10 shadow-sm">
          <Spinner className="h-8 w-8 text-accent" />
          <div className="space-y-1 text-center">
            <p className="font-medium text-foreground">
              {title ? `Opening "${title}"` : 'Loading document…'}
            </p>
            <p className="text-sm text-muted-foreground">Connecting to collaboration server</p>
          </div>
        </div>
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

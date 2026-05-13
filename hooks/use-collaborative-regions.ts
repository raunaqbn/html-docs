"use client"

import { useCallback, useEffect, useRef } from "react"
import { useStorage, useMutation, useBroadcastEvent, useEventListener } from "@/liveblocks.config"

interface UseCollaborativeRegionsProps {
  regions: Record<string, string>
  onRemoteChange: (regionKey: string, content: string) => void
}

export function useCollaborativeRegions({ regions, onRemoteChange }: UseCollaborativeRegionsProps) {
  const isLocalChange = useRef(false)
  const lastLocalUpdate = useRef<Record<string, number>>({})

  // Get the shared storage - useStorage with LiveMap returns an immutable Map snapshot
  // We need to convert it to a plain object
  const sharedRegions = useStorage((root) => {
    const regionsMap = root.regions as any
    if (!regionsMap) return null
    
    // LiveMap in useStorage returns an immutable Map-like object
    // Convert to plain object using Object.fromEntries
    try {
      // Try to convert using entries() if it exists
      if (typeof regionsMap.entries === 'function') {
        return Object.fromEntries(regionsMap.entries()) as Record<string, string>
      }
      // Otherwise it might already be a plain object
      if (typeof regionsMap === 'object') {
        return regionsMap as Record<string, string>
      }
    } catch {
      // Fallback: return null if conversion fails
    }
    return null
  })

  // Mutation to update a region in shared storage
  const updateSharedRegion = useMutation(
    ({ storage }, regionKey: string, content: string) => {
      const regionsMap = storage.get("regions")
      if (regionsMap && typeof regionsMap.set === 'function') {
        regionsMap.set(regionKey, content)
      }
    },
    []
  )

  // Broadcast event for immediate updates
  const broadcast = useBroadcastEvent()

  // Listen for broadcast events from other users
  useEventListener(({ event }) => {
    if (event.type === "CONTENT_UPDATED") {
      const { regionKey, content, timestamp } = event as any
      
      // Only apply if this isn't our own event and it's newer than our last local update
      const lastLocal = lastLocalUpdate.current[regionKey] || 0
      if (timestamp > lastLocal) {
        isLocalChange.current = false
        onRemoteChange(regionKey, content)
      }
    }
  })

  // Sync from storage when it changes (for users who join later).
  //
  // Critical: this effect MUST NOT re-fire on local-only state changes
  // (regions identity churn from setDocument). The previous version
  // had `regions` in deps; combined with handleRemoteChange's
  // unconditional setDocument, that created the React #185 max-update
  // loop. Now: deps are sharedRegions only, and we read `regions`
  // through a ref so we always see the latest value without making it
  // a dep.
  const regionsRef = useRef(regions)
  regionsRef.current = regions
  useEffect(() => {
    if (!sharedRegions || isLocalChange.current) {
      isLocalChange.current = false
      return
    }
    const localRegions = regionsRef.current
    // Check for differences and apply remote changes
    Object.entries(sharedRegions).forEach(([key, content]) => {
      if (localRegions[key] !== content) {
        const lastLocal = lastLocalUpdate.current[key] || 0
        // Only apply if we haven't made a recent local change
        if (Date.now() - lastLocal > 500) {
          onRemoteChange(key, content)
        }
      }
    })
  }, [sharedRegions, onRemoteChange])

  // Function to broadcast a local change
  const broadcastChange = useCallback(
    (regionKey: string, content: string) => {
      isLocalChange.current = true
      const timestamp = Date.now()
      lastLocalUpdate.current[regionKey] = timestamp

      // Update shared storage
      updateSharedRegion(regionKey, content)

      // Broadcast for immediate sync
      broadcast({
        type: "CONTENT_UPDATED",
        regionKey,
        content,
        timestamp,
      } as any)
    },
    [updateSharedRegion, broadcast]
  )

  return { broadcastChange }
}

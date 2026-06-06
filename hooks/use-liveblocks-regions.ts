"use client"

import { useCallback, useEffect, useRef } from "react"
import { useStorage, useMutation, useBroadcastEvent, useEventListener } from "@/liveblocks.config"

interface UseLiveblocksRegionsProps {
  // documentId is part of the shared CollaborativeRegions signature; the
  // Liveblocks backend keys off the Room (mounted with the doc id) and so
  // does not use this directly.
  documentId: string
  regions: Record<string, string>
  onRemoteChange: (regionKey: string, content: string) => void
}

export function useLiveblocksRegions({ regions, onRemoteChange }: UseLiveblocksRegionsProps) {
  const isLocalChange = useRef(false)
  const lastLocalUpdate = useRef<Record<string, number>>({})
  // Whether we've reconciled Liveblocks storage against the server-loaded
  // regions yet. One-shot per mount — see the sync effect below.
  const didReconcile = useRef(false)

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
    if (!sharedRegions) return
    const localRegions = regionsRef.current

    // First storage snapshot after mount: reconcile, don't blindly pull.
    //
    // `localRegions` comes from `getDocument`, which is force-dynamic and is
    // therefore the freshest *persisted* state of the doc — it includes edits
    // made through paths that never touch Liveblocks (the document API,
    // version restores, server-side migrations). Liveblocks storage, by
    // contrast, persists in Liveblocks' own backend: it is seeded once when
    // the room is first created and is only ever updated by live editor
    // sessions. So storage can be arbitrarily stale.
    //
    // The old behaviour pulled that stale storage DOWN over the fresh local
    // state, which made any non-Liveblocks edit invisible in the editor
    // forever (present mode reads the DB and looked correct; the editor did
    // not). Instead, on the first snapshot we push the DB value UP into
    // storage wherever the two disagree — the DB wins — which fixes the
    // editor and heals storage for whoever joins next.
    if (!didReconcile.current) {
      didReconcile.current = true
      let corrected = false
      for (const [key, content] of Object.entries(localRegions)) {
        if (sharedRegions[key] !== content) {
          updateSharedRegion(key, content)
          corrected = true
        }
      }
      // We just mutated storage; the snapshot in hand is pre-correction.
      // Skip the pull this tick and let the next (consistent) snapshot flow.
      if (corrected) return
    }

    if (isLocalChange.current) {
      isLocalChange.current = false
      return
    }

    // Steady state: apply genuine remote changes from other live sessions.
    Object.entries(sharedRegions).forEach(([key, content]) => {
      if (localRegions[key] !== content) {
        const lastLocal = lastLocalUpdate.current[key] || 0
        // Only apply if we haven't made a recent local change
        if (Date.now() - lastLocal > 500) {
          onRemoteChange(key, content)
        }
      }
    })
  }, [sharedRegions, onRemoteChange, updateSharedRegion])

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

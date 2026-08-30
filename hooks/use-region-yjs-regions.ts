"use client"

import { useCallback, useEffect, useMemo, useRef } from "react"
import * as Y from "yjs"
import { createClient } from "@/lib/supabase/client"
import {
  isRegionYjsSafeContent,
  readRegionYjsContents,
  regionYjsMap,
  removeRegionFromYjs,
  setRegionYjsContent,
} from "@/lib/region-yjs-model"

const REMOTE_ORIGIN = Symbol("region-yjs-remote")
const OUTBOX_ORIGIN = Symbol("region-yjs-outbox")
const LOCAL_ORIGIN = Symbol("region-yjs-local")
const CATCH_UP_INTERVAL_MS = 30_000

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

function outboxKey(documentId: string): string {
  return `html-docs:region-yjs-outbox:v2:${documentId}`
}

interface UseRegionYjsRegionsProps {
  enabled: boolean
  documentId: string
  regions: Record<string, string>
  onRemoteChange: (regionKey: string, content: string) => void
  legacySaveRegion: (regionKey: string, content: string) => Promise<void>
}

/**
 * Additive Yjs transport for compatibility-safe region text.
 *
 * The HTML shell and region keys never enter this hook. Rich/custom HTML is
 * handed to legacySaveRegion, preserving imported/agent-authored fidelity and
 * all comment anchors.
 */
export function useRegionYjsRegions({
  enabled,
  documentId,
  regions,
  onRemoteChange,
  legacySaveRegion,
}: UseRegionYjsRegionsProps) {
  // A document id defines one CRDT identity; switching docs must never reuse
  // clocks or offline updates from the prior artifact.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ydoc = useMemo(() => new Y.Doc(), [documentId])
  const enabledRef = useRef(enabled)
  const readyRef = useRef(false)
  const availableRef = useRef(false)
  const editableRef = useRef(false)
  const generationRef = useRef<string | null>(null)
  const cancelledRef = useRef(false)
  const pendingUpdatesRef = useRef<Uint8Array[]>([])
  const skipBroadcastRef = useRef(new Map<string, string>())
  const renderedRef = useRef<Record<string, string>>({ ...regions })
  const flushPromiseRef = useRef<Promise<void> | null>(null)
  const onRemoteChangeRef = useRef(onRemoteChange)
  const legacySaveRegionRef = useRef(legacySaveRegion)

  useEffect(() => {
    enabledRef.current = enabled
    onRemoteChangeRef.current = onRemoteChange
    legacySaveRegionRef.current = legacySaveRegion
  }, [enabled, legacySaveRegion, onRemoteChange])

  useEffect(() => {
    for (const [key, content] of Object.entries(regions)) {
      renderedRef.current[key] = content
    }
  }, [regions])

  const persistOutbox = useCallback(() => {
    if (typeof window === "undefined") return
    const pending = pendingUpdatesRef.current
    const generation = generationRef.current
    if (pending.length === 0 || !generation) {
      window.localStorage.removeItem(outboxKey(documentId))
      return
    }
    window.localStorage.setItem(
      outboxKey(documentId),
      JSON.stringify({
        generation,
        update: bytesToBase64(Y.mergeUpdates(pending)),
      }),
    )
  }, [documentId])

  const emitCurrentManagedRegions = useCallback(() => {
    const current = readRegionYjsContents(ydoc)
    for (const [key, content] of Object.entries(current)) {
      if (renderedRef.current[key] === content) continue
      renderedRef.current[key] = content
      onRemoteChangeRef.current(key, content)
    }
  }, [ydoc])

  const flush = useCallback(async () => {
    if (
      !enabledRef.current ||
      !readyRef.current ||
      !availableRef.current ||
      !editableRef.current
    ) {
      return
    }
    if (flushPromiseRef.current) return flushPromiseRef.current

    const run = async () => {
      while (
        !cancelledRef.current &&
        pendingUpdatesRef.current.length > 0
      ) {
        const sentCount = pendingUpdatesRef.current.length
        const batch = Y.mergeUpdates(
          pendingUpdatesRef.current.slice(0, sentCount),
        )
        const response = await fetch(
          `/api/region-documents/${documentId}/state`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              update: bytesToBase64(batch),
              generation: generationRef.current,
            }),
          },
        )
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: string
            code?: string
          } | null
          if (
            response.status === 409 &&
            body?.code === "stale_generation"
          ) {
            pendingUpdatesRef.current = []
            persistOutbox()
            if (typeof window !== "undefined") window.location.reload()
          }
          throw new Error(
            body?.error || "Collaborative region update could not be saved.",
          )
        }
        pendingUpdatesRef.current.splice(0, sentCount)
        persistOutbox()
      }
    }

    flushPromiseRef.current = run().finally(() => {
      flushPromiseRef.current = null
    })
    return flushPromiseRef.current
  }, [documentId, persistOutbox])

  const applyLocalContent = useCallback(
    (regionKey: string, content: string) => {
      if (!enabledRef.current) return false
      if (!readyRef.current) return false
      if (!availableRef.current) return false

      if (isRegionYjsSafeContent(content)) {
        setRegionYjsContent(ydoc, regionKey, content, LOCAL_ORIGIN)
        return true
      }

      // Formatting/custom markup exits the compatibility-safe CRDT. The
      // deletion is persisted before the legacy HTML row write on save.
      removeRegionFromYjs(ydoc, regionKey, LOCAL_ORIGIN)
      return false
    },
    [ydoc],
  )

  useEffect(() => {
    cancelledRef.current = false
    readyRef.current = false
    availableRef.current = false
    editableRef.current = false
    generationRef.current = null
    pendingUpdatesRef.current = []
    skipBroadcastRef.current.clear()

    if (!enabled) {
      readyRef.current = true
      return () => {
        cancelledRef.current = true
      }
    }

    const onUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === LOCAL_ORIGIN) {
        pendingUpdatesRef.current.push(update)
        persistOutbox()
      }
      emitCurrentManagedRegions()
    }
    ydoc.on("update", onUpdate)

    const supabase = createClient()
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let catchUpPromise: Promise<void> | null = null
    let lastCatchUpAt = 0
    const stateUrl = () => {
      const vector = bytesToBase64(Y.encodeStateVector(ydoc))
      return `/api/region-documents/${documentId}/state?stateVector=${encodeURIComponent(vector)}`
    }
    const applyPayload = async (withVector: boolean) => {
      const response = await fetch(
        withVector
          ? stateUrl()
          : `/api/region-documents/${documentId}/state`,
        {
          cache: "no-store",
          credentials: "same-origin",
        },
      )
      if (!response.ok) {
        if (response.status === 409 || response.status === 404) {
          availableRef.current = false
          readyRef.current = true
          return
        }
        throw new Error("Collaborative region state could not be loaded.")
      }
      const payload = (await response.json()) as {
        enabled?: boolean
        editable?: boolean
        update?: string
        generation?: string
      }
      if (!payload.enabled) {
        availableRef.current = false
        readyRef.current = true
        return
      }
      if (!payload.generation) {
        throw new Error("Collaborative region generation is missing.")
      }
      if (
        generationRef.current &&
        generationRef.current !== payload.generation
      ) {
        availableRef.current = false
        readyRef.current = true
        pendingUpdatesRef.current = []
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(outboxKey(documentId))
          window.location.reload()
        }
        return
      }
      generationRef.current = payload.generation
      availableRef.current = true
      editableRef.current = Boolean(payload.editable)
      if (payload.update) {
        Y.applyUpdate(ydoc, base64ToBytes(payload.update), REMOTE_ORIGIN)
      }
    }
    const catchUp = () => {
      if (cancelledRef.current || !availableRef.current) {
        return Promise.resolve()
      }
      if (document.visibilityState === "hidden") return Promise.resolve()
      if (Date.now() - lastCatchUpAt < 5_000) return Promise.resolve()
      if (catchUpPromise) return catchUpPromise
      lastCatchUpAt = Date.now()
      catchUpPromise = applyPayload(true).finally(() => {
        catchUpPromise = null
      })
      return catchUpPromise
    }
    const repairFromServer = () => {
      if (document.visibilityState === "hidden") return
      void catchUp()
        .then(() => flush())
        .catch((error) => {
          console.error("[region-yjs] catch-up failed:", error)
        })
    }
    const repairWhenVisible = () => {
      if (document.visibilityState === "visible") repairFromServer()
    }

    const channel = supabase.channel(`region-yjs:${documentId}`, {
      config: {
        private: true,
        broadcast: { self: false, ack: false },
      },
    })
    channel.on(
      "broadcast",
      { event: "yjs-update" },
      (message: {
        payload?: { update?: unknown; generation?: unknown }
      }) => {
        if (typeof message.payload?.update !== "string") return
        if (
          typeof message.payload.generation !== "string" ||
          message.payload.generation !== generationRef.current
        ) {
          return
        }
        try {
          Y.applyUpdate(
            ydoc,
            base64ToBytes(message.payload.update),
            REMOTE_ORIGIN,
          )
        } catch {
          // The state-vector poll is the repair path for malformed/missed
          // broadcast messages.
        }
      },
    )

    void (async () => {
      try {
        await applyPayload(false)
        if (cancelledRef.current || !availableRef.current) return

        if (typeof window !== "undefined") {
          const stored = window.localStorage.getItem(outboxKey(documentId))
          if (stored) {
            try {
              const parsed = JSON.parse(stored) as {
                generation?: unknown
                update?: unknown
              }
              if (
                parsed.generation === generationRef.current &&
                typeof parsed.update === "string"
              ) {
                const update = base64ToBytes(parsed.update)
                pendingUpdatesRef.current.push(update)
                Y.applyUpdate(ydoc, update, OUTBOX_ORIGIN)
              } else {
                window.localStorage.removeItem(outboxKey(documentId))
              }
            } catch {
              window.localStorage.removeItem(outboxKey(documentId))
            }
          }
        }

        // Close the race between the initial full-state request and a save
        // that used the server writer while this hook was booting.
        await catchUp()
        readyRef.current = true
        emitCurrentManagedRegions()

        await supabase.realtime.setAuth().catch(() => {})
        if (!cancelledRef.current) {
          channel.subscribe((status: string) => {
            // A subscription can be re-established after a laptop wakes or
            // the network changes. Repair any gap before trusting broadcasts.
            if (status === "SUBSCRIBED" && readyRef.current) {
              repairFromServer()
            }
          })
        }
        pollTimer = setInterval(repairFromServer, CATCH_UP_INTERVAL_MS)
        window.addEventListener("online", repairFromServer)
        document.addEventListener("visibilitychange", repairWhenVisible)

        if (pendingUpdatesRef.current.length > 0) {
          await flush()
        }
      } catch (error) {
        // Compatibility rule: failure to initialize Yjs leaves the existing
        // save/realtime path active. Never make an imported document
        // uneditable because the additive collaboration service is down.
        console.error("[region-yjs] initialization failed; using legacy sync:", error)
        availableRef.current = false
        readyRef.current = true
      }
    })()

    return () => {
      cancelledRef.current = true
      if (pollTimer) clearInterval(pollTimer)
      window.removeEventListener("online", repairFromServer)
      document.removeEventListener("visibilitychange", repairWhenVisible)
      ydoc.off("update", onUpdate)
      void supabase.removeChannel(channel)
      persistOutbox()
    }
  }, [
    applyLocalContent,
    documentId,
    emitCurrentManagedRegions,
    enabled,
    flush,
    persistOutbox,
    ydoc,
  ])

  const broadcastChange = useCallback(
    (regionKey: string, content: string) => {
      if (skipBroadcastRef.current.get(regionKey) === content) {
        skipBroadcastRef.current.delete(regionKey)
        return
      }
      applyLocalContent(regionKey, content)
    },
    [applyLocalContent],
  )

  const saveRegion = useCallback(
    async (regionKey: string, content: string) => {
      if (!enabledRef.current) {
        await legacySaveRegionRef.current(regionKey, content)
        return
      }
      if (!readyRef.current) {
        await legacySaveRegionRef.current(regionKey, content)
        skipBroadcastRef.current.set(regionKey, content)
        return
      }
      if (!availableRef.current) {
        await legacySaveRegionRef.current(regionKey, content)
        skipBroadcastRef.current.set(regionKey, content)
        return
      }

      const managed = applyLocalContent(regionKey, content)
      if (managed && regionYjsMap(ydoc).has(regionKey)) {
        await flush()
        return
      }

      // Flush a possible Yjs-key deletion before saving rich HTML so another
      // client cannot continue treating this region as plain CRDT text.
      await flush()
      await legacySaveRegionRef.current(regionKey, content)
    },
    [applyLocalContent, flush, ydoc],
  )

  return { broadcastChange, saveRegion }
}

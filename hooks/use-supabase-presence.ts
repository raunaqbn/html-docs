"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { RealtimeChannel } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"

export interface OnlinePeer {
  userId: string
  name: string
  color: string
  avatarUrl: string | null
}

export interface SelfIdentity {
  userId: string
  name: string
  color: string
  avatarUrl: string | null
}

export type CursorMap = Map<string, { x: number; y: number }>

interface UseSupabasePresenceProps {
  documentId: string
  self: SelfIdentity
  enabled: boolean
}

// Cursor broadcasts are ephemeral and high-frequency. Cap our outbound rate;
// inbound positions are read off a ref by an rAF loop in the cursor layer, so
// they never trigger React re-renders here.
const CURSOR_THROTTLE_MS = 45

/**
 * Live presence over Supabase Realtime — the cursor + "who's online"
 * equivalent of Liveblocks presence, used when COLLAB_BACKEND === 'supabase'.
 *
 * Two Realtime primitives on one channel:
 *   • Presence  → channel.track()/presenceState() drives the online roster
 *     (avatars). Updates land in React state (`online`) but only on
 *     join/leave, which is rare and cheap.
 *   • Broadcast → ephemeral cursor positions. These arrive ~20×/s per peer,
 *     so we write them into a ref (`cursorsRef`) WITHOUT setState; the cursor
 *     layer animates from the ref via requestAnimationFrame. This keeps the
 *     (large) document viewer from re-rendering on every cursor move.
 *
 * No DB tables / RLS involved — presence and broadcast are pure WebSocket
 * fan-out, so anonymous viewers participate too.
 */
export function useSupabasePresence({ documentId, self, enabled }: UseSupabasePresenceProps) {
  const [online, setOnline] = useState<OnlinePeer[]>([])
  const cursorsRef = useRef<CursorMap>(new Map())
  const channelRef = useRef<RealtimeChannel | null>(null)
  const subscribedRef = useRef(false)

  // Read latest self without making it a subscription dependency for the
  // *mutable* fields (name/avatar/color) — those re-announce via track() below
  // without tearing down the channel. The channel IS keyed by userId, though,
  // so an identity flip (anon → signed-in, or sign-out) must recreate it (see
  // the effect deps) or the old presence key lingers as a phantom peer.
  const selfRef = useRef(self)
  selfRef.current = self

  useEffect(() => {
    if (!enabled || !documentId) return

    const supabase = createClient()
    const channel = supabase.channel(`presence:doc:${documentId}`, {
      config: {
        presence: { key: self.userId },
        broadcast: { self: false },
      },
    })
    channelRef.current = channel

    channel.on("presence", { event: "sync" }, () => {
      const state = channel.presenceState() as Record<
        string,
        Array<{
          userId?: string
          name?: string
          color?: string
          avatarUrl?: string | null
        }>
      >
      const roster: OnlinePeer[] = []
      const present = new Set<string>()
      for (const entries of Object.values(state)) {
        const e = entries[0]
        if (!e?.userId) continue
        present.add(e.userId)
        roster.push({
          userId: e.userId,
          name: e.name ?? "Guest",
          color: e.color ?? "#888888",
          avatarUrl: e.avatarUrl ?? null,
        })
      }
      // Drop cursors for peers who have left.
      for (const uid of cursorsRef.current.keys()) {
        if (!present.has(uid)) cursorsRef.current.delete(uid)
      }
      setOnline(roster)
    })

    channel.on("broadcast", { event: "cursor" }, ({ payload }) => {
      const p = payload as { userId?: string; x?: number | null; y?: number | null }
      if (!p?.userId || p.userId === selfRef.current.userId) return
      if (p.x == null || p.y == null) {
        cursorsRef.current.delete(p.userId)
      } else {
        cursorsRef.current.set(p.userId, { x: p.x, y: p.y })
      }
    })

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        subscribedRef.current = true
        channel.track({
          userId: selfRef.current.userId,
          name: selfRef.current.name,
          color: selfRef.current.color,
          avatarUrl: selfRef.current.avatarUrl,
          online_at: new Date().toISOString(),
        })
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.error(
          `[supabase-presence] channel ${status} for document ${documentId}`,
        )
      }
    })

    return () => {
      subscribedRef.current = false
      cursorsRef.current.clear()
      setOnline([])
      supabase.removeChannel(channel)
      channelRef.current = null
    }
  }, [documentId, enabled, self.userId])

  // Parts of the identity resolve asynchronously (display name from the
  // profile, avatar/Gravatar URL from a hash) — re-announce so peers see
  // them without waiting for a reconnect.
  useEffect(() => {
    const ch = channelRef.current
    if (!ch || !subscribedRef.current) return
    ch.track({
      userId: self.userId,
      name: self.name,
      color: self.color,
      avatarUrl: self.avatarUrl,
      online_at: new Date().toISOString(),
    })
  }, [self.userId, self.name, self.color, self.avatarUrl])

  // ── Throttled outbound cursor broadcast ─────────────────────────────────
  const lastSentRef = useRef(0)
  const pendingRef = useRef<{ x: number; y: number } | null>(null)
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const rawSend = useCallback((cursor: { x: number; y: number } | null) => {
    const ch = channelRef.current
    if (!ch) return
    ch.send({
      type: "broadcast",
      event: "cursor",
      payload: {
        userId: selfRef.current.userId,
        x: cursor?.x ?? null,
        y: cursor?.y ?? null,
      },
    })
  }, [])

  const sendCursor = useCallback(
    (cursor: { x: number; y: number } | null) => {
      // pointer left the surface → tell peers to drop our cursor immediately.
      if (cursor === null) {
        pendingRef.current = null
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current)
          flushTimerRef.current = null
        }
        rawSend(null)
        return
      }
      const now = performance.now()
      const elapsed = now - lastSentRef.current
      if (elapsed >= CURSOR_THROTTLE_MS) {
        lastSentRef.current = now
        pendingRef.current = null
        if (flushTimerRef.current) {
          clearTimeout(flushTimerRef.current)
          flushTimerRef.current = null
        }
        rawSend(cursor)
        return
      }
      // Within the throttle window — stash and flush on the trailing edge so
      // the peer sees our final resting position.
      pendingRef.current = cursor
      if (!flushTimerRef.current) {
        flushTimerRef.current = setTimeout(() => {
          flushTimerRef.current = null
          if (pendingRef.current) {
            lastSentRef.current = performance.now()
            rawSend(pendingRef.current)
            pendingRef.current = null
          }
        }, CURSOR_THROTTLE_MS - elapsed)
      }
    },
    [rawSend],
  )

  return { online, cursorsRef, sendCursor, selfId: self.userId }
}

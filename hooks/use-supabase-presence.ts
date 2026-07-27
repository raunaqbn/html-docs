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

export type CursorMap = Map<
  string,
  {
    x: number
    y: number
    activity?: string
    phase?: string
    selectionRects?: Array<{
      x: number
      y: number
      width: number
      height: number
    }>
  }
>

export type AgentCursor = {
  x: number
  y: number
  activity: string
  phase: string
  selectionRects?: Array<{
    x: number
    y: number
    width: number
    height: number
  }>
}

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
  const agentPeersRef = useRef<Map<string, OnlinePeer>>(new Map())
  const channelRef = useRef<RealtimeChannel | null>(null)
  const subscribedRef = useRef(false)

  // Read latest self without making identity changes tear down the shared
  // topic. Realtime now reuses channels by topic, so an immediate unsubscribe
  // + subscribe can otherwise hand the next effect an already-joined channel.
  // track() below replaces the metadata under the stable presence key.
  const selfRef = useRef(self)
  useEffect(() => {
    selfRef.current = self
  }, [self])

  useEffect(() => {
    if (!enabled || !documentId) return

    const supabase = createClient()
    const cursors = cursorsRef.current
    const agentPeers = agentPeersRef.current
    const channel = supabase.channel(`presence:doc:${documentId}`, {
      config: {
        presence: { key: selfRef.current.userId },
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
      roster.push(...agentPeers.values())
      // Drop cursors for peers who have left.
      for (const uid of cursors.keys()) {
        if (!present.has(uid) && !agentPeers.has(uid)) {
          cursors.delete(uid)
        }
      }
      setOnline(roster)
    })

    channel.on(
      "broadcast",
      { event: "cursor" },
      ({ payload }: { payload: unknown }) => {
        const p = payload as {
          userId?: string
          x?: number | null
          y?: number | null
          activity?: string
          phase?: string
          selectionRects?: AgentCursor['selectionRects']
        }
        const userId = p?.userId
        if (!userId || userId === selfRef.current.userId) return
        if (p.x == null || p.y == null) {
          cursors.delete(userId)
          if (userId.startsWith("docsmith:")) {
            agentPeers.delete(userId)
            setOnline((current) =>
              current.filter((peer) => peer.userId !== userId),
            )
          }
        } else {
          cursors.set(userId, {
            x: p.x,
            y: p.y,
            activity: p.activity,
            phase: p.phase,
            selectionRects: p.selectionRects,
          })
          if (userId.startsWith("docsmith:")) {
            const peer = {
              userId,
              name: "Docsmith",
              color: "#2876d2",
              avatarUrl: null,
            }
            agentPeers.set(userId, peer)
            setOnline((current) =>
              current.some((entry) => entry.userId === userId)
                ? current
                : [...current, peer],
            )
          }
        }
      },
    )

    channel.subscribe((status: string) => {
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
      cursors.clear()
      agentPeers.clear()
      setOnline([])
      supabase.removeChannel(channel)
      channelRef.current = null
    }
  }, [documentId, enabled])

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

  const rawSendAs = useCallback(
    (
      userId: string,
      cursor: {
        x: number
        y: number
        activity?: string
        phase?: string
        selectionRects?: AgentCursor['selectionRects']
      } | null,
    ) => {
      const ch = channelRef.current
      if (!ch) return
      ch.send({
        type: "broadcast",
        event: "cursor",
        payload: {
          userId,
          x: cursor?.x ?? null,
          y: cursor?.y ?? null,
          activity: cursor?.activity,
          phase: cursor?.phase,
          selectionRects: cursor?.selectionRects,
        },
      })
    },
    [],
  )

  const rawSend = useCallback(
    (cursor: { x: number; y: number } | null) => {
      rawSendAs(selfRef.current.userId, cursor)
    },
    [rawSendAs],
  )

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

  const sendAgentCursor = useCallback(
    (agentId: string, cursor: AgentCursor | null) => {
      rawSendAs(agentId, cursor)
    },
    [rawSendAs],
  )

  return {
    online,
    cursorsRef,
    sendCursor,
    sendAgentCursor,
    selfId: self.userId,
  }
}

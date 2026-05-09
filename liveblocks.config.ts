"use client"

import { createClient } from "@liveblocks/client"
import { createRoomContext, createLiveblocksContext } from "@liveblocks/react"

const client = createClient({
  authEndpoint: "/api/liveblocks-auth",
})

// Presence type for cursor positions and user awareness
export type Presence = {
  cursor: { x: number; y: number } | null
  selectedRegion: string | null
  name: string
  color: string
}

// Storage types for collaborative data
export type Storage = {
  // We'll use Yjs for TipTap content, so storage is minimal here
}

// User metadata
export type UserMeta = {
  id: string
  info: {
    name: string
    email: string
    avatar?: string
    color: string
  }
}

// Room event types
export type RoomEvent = {
  type: "CONTENT_UPDATED"
  regionKey: string
  userId: string
}

// Thread metadata for comments
export type ThreadMetadata = {
  regionKey: string
  resolved: boolean
  createdAt: number
}

export const {
  suspense: {
    RoomProvider,
    useRoom,
    useMyPresence,
    useUpdateMyPresence,
    useOthersMapped,
    useOthers,
    useSelf,
    useBroadcastEvent,
    useEventListener,
    useStorage,
    useMutation,
  },
} = createRoomContext<Presence, Storage, UserMeta, RoomEvent, ThreadMetadata>(client)

export const {
  suspense: {
    LiveblocksProvider,
    useInboxNotifications,
    useUnreadInboxNotificationsCount,
  },
} = createLiveblocksContext(client)

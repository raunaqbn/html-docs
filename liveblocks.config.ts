"use client"

import { createClient } from "@liveblocks/client"
import { createRoomContext, createLiveblocksContext } from "@liveblocks/react"

// Create the Liveblocks client
const client = createClient({
  authEndpoint: "/api/liveblocks-auth",
})

// Presence represents the properties that exist on every user in the Room
// and that will automatically be kept in sync.
type Presence = {
  cursor: { x: number; y: number } | null
  selectedRegion: string | null
  name: string
  color: string
}

// Storage represents the shared document state
type Storage = {
  regions: Record<string, string>
}

// UserMeta represents static metadata on each user
type UserMeta = {
  id: string
  info: {
    name: string
    email: string
    avatar?: string
    color: string
  }
}

// RoomEvent represents the type of custom events
type RoomEvent = {
  type: "REGION_UPDATED"
  regionKey: string
  content: string
  userId: string
}

// ThreadMetadata represents metadata on each thread
type ThreadMetadata = {
  regionKey: string
  resolved: boolean
}

export const {
  RoomProvider,
  useRoom,
  useMyPresence,
  useUpdateMyPresence,
  useSelf,
  useOthers,
  useOthersMapped,
  useOthersConnectionIds,
  useOther,
  useBroadcastEvent,
  useEventListener,
  useStorage,
  useMutation,
  useStatus,
  useLostConnectionListener,
} = createRoomContext<Presence, Storage, UserMeta, RoomEvent, ThreadMetadata>(client)

export const {
  LiveblocksProvider,
  useInboxNotifications,
  useUnreadInboxNotificationsCount,
  useMarkAllInboxNotificationsAsRead,
  useMarkInboxNotificationAsRead,
} = createLiveblocksContext(client)

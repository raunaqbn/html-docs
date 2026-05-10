"use client"

import { createClient, LiveMap } from "@liveblocks/client"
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
  // Regions map stores the content of each editable region
  regions: LiveMap<string, string>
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
export type RoomEvent =
  | {
      type: "CONTENT_UPDATED"
      regionKey: string
      userId: string
    }
  // Fired by any session that creates / edits / deletes / resolves a comment.
  // Other sessions listen and re-fetch comment data so highlights and the
  // panel stay in sync without a refresh.
  | {
      type: "COMMENTS_CHANGED"
    }
  // Fired when a region is added/duplicated/deleted, i.e. the document's
  // structure (not just region content) changed. Other sessions trigger a
  // router.refresh() to pick up the new shell HTML.
  | {
      type: "REGIONS_CHANGED"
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

"use client"

import { COLLAB_BACKEND } from "@/lib/collab-backend"
import { useLiveblocksRegions } from "@/hooks/use-liveblocks-regions"
import { useSupabaseRegions } from "@/hooks/use-supabase-regions"

export interface UseCollaborativeRegionsProps {
  documentId: string
  regions: Record<string, string>
  shellHtml: string
  onRemoteChange: (regionKey: string, content: string) => void
  onRemoteStructureChange: () => void
}

/**
 * Region-sync hook, backend-selected at module load via COLLAB_BACKEND.
 *
 * The binding is chosen once and never changes for the life of the app, so
 * the call site always invokes the same hook in the same order — rules of
 * hooks are satisfied. Both implementations share the signature above.
 *
 * Note the Liveblocks implementation calls Liveblocks hooks that require a
 * surrounding Room; it is only ever selected when COLLAB_BACKEND ===
 * 'liveblocks', in which case DocumentViewer mounts the Room. In Supabase
 * mode the Liveblocks hook is never called, so no Room is needed.
 */
export const useCollaborativeRegions =
  COLLAB_BACKEND === "liveblocks" ? useLiveblocksRegions : useSupabaseRegions

"use client"

import { COLLAB_BACKEND } from "@/lib/collab-backend"
import { useLiveblocksRegions } from "@/hooks/use-liveblocks-regions"
import { useSupabaseRegions } from "@/hooks/use-supabase-regions"
import { useRegionYjsRegions } from "@/hooks/use-region-yjs-regions"

export interface UseCollaborativeRegionsProps {
  documentId: string
  regions: Record<string, string>
  shellHtml: string
  onRemoteChange: (regionKey: string, content: string) => void
  onRemoteStructureChange: () => void
  regionSyncEngine?: "legacy" | "yjs"
  saveRegion: (regionKey: string, content: string) => Promise<void>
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
function useSupabaseOrYjsRegions(props: UseCollaborativeRegionsProps) {
  // Keep the row-WAL subscription active in Yjs mode: it carries structural
  // changes and rich/custom regions that deliberately remain on legacy
  // persistence. Eligible plain regions additionally receive CRDT updates.
  const supabase = useSupabaseRegions(props)
  const yjs = useRegionYjsRegions({
    enabled: props.regionSyncEngine === "yjs",
    documentId: props.documentId,
    regions: props.regions,
    onRemoteChange: props.onRemoteChange,
    legacySaveRegion: props.saveRegion,
  })

  return {
    broadcastChange: (regionKey: string, content: string) => {
      supabase.broadcastChange(regionKey, content)
      yjs.broadcastChange(regionKey, content)
    },
    noteLocalStructuralChange: supabase.noteLocalStructuralChange,
    saveRegion: yjs.saveRegion,
  }
}

function useLiveblocksWithLegacySave(props: UseCollaborativeRegionsProps) {
  const liveblocks = useLiveblocksRegions(props)
  return {
    ...liveblocks,
    // Liveblocks fans structural changes out through its own storage rather
    // than Postgres WAL, so there is no row-level self-echo to suppress here.
    noteLocalStructuralChange: (_regionKeys: Iterable<string>) => {},
    saveRegion: props.saveRegion,
  }
}

export const useCollaborativeRegions =
  COLLAB_BACKEND === "liveblocks"
    ? useLiveblocksWithLegacySave
    : useSupabaseOrYjsRegions

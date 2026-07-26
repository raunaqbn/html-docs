"use client"

import { useCallback, useEffect, useRef } from "react"
import { createClient } from "@/lib/supabase/client"

interface UseSupabaseRegionsProps {
  documentId: string
  // `regions` is part of the shared CollaborativeRegions signature. The
  // Supabase backend doesn't need an initial snapshot — the DB is already
  // the source of truth and region content is loaded server-side — so it's
  // accepted but unused.
  regions: Record<string, string>
  shellHtml: string
  onRemoteChange: (regionKey: string, content: string) => void
  onRemoteStructureChange: () => void
}

// How long after a local write we ignore the matching echo coming back
// through postgres_changes. The persisted UPDATE fans out to every
// subscriber including us; without this guard we'd re-apply our own edit.
// (handleRemoteChange also no-ops when content already matches, so this is
// belt-and-suspenders against a transient mismatch.)
const SELF_ECHO_WINDOW_MS = 1500

type PostgresChangePayload = {
  eventType: "INSERT" | "UPDATE" | "DELETE"
  new: Record<string, unknown>
  old: Record<string, unknown>
}

/**
 * Region sync over Supabase Realtime.
 *
 * Server-mediated push, identical in spirit to the comment sync already in
 * document-viewer.tsx: the editor persists each region edit to the
 * `editable_regions` table (shadow-dom-viewer's debounced `updateRegion`),
 * Postgres' WAL feeds Supabase Realtime, and every subscriber with a
 * matching `document_id` filter receives the new row. There is no peer
 * broadcast and therefore none of the self-echo / listener-accumulation
 * failure modes that crashed tabs under Liveblocks broadcast.
 *
 * Because persistence already happens through `updateRegion`, this hook
 * does NOT push anything on a local edit — `broadcastChange` only records a
 * timestamp so the inbound echo of our own write is suppressed.
 *
 * One-time Supabase setup required: enable Realtime on editable_regions and
 * documents (run scripts/sql/editable_regions_realtime.sql). Region WAL
 * events carry content; document WAL events signal shell/structure changes.
 * Without the publication entries the subscription succeeds but no row
 * events arrive.
 */
export function useSupabaseRegions({
  documentId,
  shellHtml,
  onRemoteChange,
  onRemoteStructureChange,
}: UseSupabaseRegionsProps) {
  const lastLocalUpdate = useRef<Record<string, number>>({})

  // Read onRemoteChange through a ref so the subscription effect can depend
  // on documentId alone — we never want to tear down and re-open the
  // channel just because the callback identity changed.
  const onRemoteChangeRef = useRef(onRemoteChange)
  const onRemoteStructureChangeRef = useRef(onRemoteStructureChange)
  const shellHtmlRef = useRef(shellHtml)
  useEffect(() => {
    onRemoteChangeRef.current = onRemoteChange
    onRemoteStructureChangeRef.current = onRemoteStructureChange
    shellHtmlRef.current = shellHtml
  }, [onRemoteChange, onRemoteStructureChange, shellHtml])

  useEffect(() => {
    if (!documentId) return

    const supabase = createClient()
    let structureTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleStructureRefresh = () => {
      if (structureTimer) clearTimeout(structureTimer)
      // Structural persistence spans the shell row plus one or more region
      // rows. Debounce their WAL events so peers refetch one consistent
      // snapshot after the final write lands.
      structureTimer = setTimeout(() => {
        structureTimer = null
        onRemoteStructureChangeRef.current()
      }, 180)
    }
    const channel = supabase
      .channel(`editable_regions:${documentId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "editable_regions",
          filter: `document_id=eq.${documentId}`,
        },
        (payload: PostgresChangePayload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "DELETE") {
            scheduleStructureRefresh()
          }
          if (payload.eventType !== "UPDATE") return
          const row = payload.new as { region_key?: string; content?: string }
          if (!row?.region_key) return

          // Suppress the echo of our own recent write.
          const lastLocal = lastLocalUpdate.current[row.region_key] || 0
          if (Date.now() - lastLocal < SELF_ECHO_WINDOW_MS) return

          onRemoteChangeRef.current(row.region_key, row.content ?? "")
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "documents",
          filter: `id=eq.${documentId}`,
        },
        (payload: PostgresChangePayload) => {
          const row = payload.new as { html_content?: string }
          if (
            typeof row.html_content === "string" &&
            row.html_content !== shellHtmlRef.current
          ) {
            scheduleStructureRefresh()
          }
        },
      )
      .subscribe((status: string) => {
        // Surface subscription health — a silent zero (subscribed but no
        // events) usually means editable_regions isn't in the
        // supabase_realtime publication. Don't let that fail silently.
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error(
            `[supabase-regions] channel ${status} for document ${documentId} — ` +
              `are editable_regions and documents in the supabase_realtime publication?`,
          )
        }
      })

    return () => {
      if (structureTimer) clearTimeout(structureTimer)
      supabase.removeChannel(channel)
    }
  }, [documentId])

  // Local edit: persistence is handled by updateRegion elsewhere. We only
  // mark the time so the inbound echo of this write is ignored above.
  const broadcastChange = useCallback((regionKey: string, _content: string) => {
    lastLocalUpdate.current[regionKey] = Date.now()
  }, [])

  return { broadcastChange }
}

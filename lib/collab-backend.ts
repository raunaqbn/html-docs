/**
 * Real-time collaboration backend selector.
 *
 * Two interchangeable backends power live region sync between sessions:
 *
 *   • 'supabase'   — Supabase Realtime `postgres_changes` on the
 *                    `editable_regions` table. Server-mediated push (the
 *                    same model already used for comments). No extra vendor.
 *                    Live multi-cursor presence is NOT provided by this
 *                    backend yet (it's Liveblocks-only for now).
 *
 *   • 'liveblocks' — Liveblocks Room + LiveMap storage. Adds live cursors /
 *                    avatars on top of region sync.
 *
 * Controlled by NEXT_PUBLIC_COLLAB_BACKEND (must be NEXT_PUBLIC_ so the
 * client bundle can read it). Anything other than the literal 'liveblocks'
 * resolves to 'supabase' — the default. Flip to 'liveblocks' to roll back.
 *
 * IMPORTANT: this is read at module-eval time and is constant for the life
 * of the app. Do not mutate it at runtime — the region-sync hook is selected
 * from it once (see hooks/use-collaborative-regions.ts), so changing it
 * mid-session would violate the rules of hooks.
 */
export type CollabBackend = 'supabase' | 'liveblocks'

export const COLLAB_BACKEND: CollabBackend =
  process.env.NEXT_PUBLIC_COLLAB_BACKEND === 'liveblocks'
    ? 'liveblocks'
    : 'supabase'

export const isLiveblocksBackend = COLLAB_BACKEND === 'liveblocks'
export const isSupabaseBackend = COLLAB_BACKEND === 'supabase'

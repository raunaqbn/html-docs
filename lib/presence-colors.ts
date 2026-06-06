// Stable per-user color palette for presence (cursors + avatars). Each user
// always gets the same color (derived from their id) so their cursor/avatar
// doesn't flicker between sessions. Mirrors the palette in
// app/api/liveblocks-auth/route.ts so the two backends look identical.
export const PRESENCE_COLORS = [
  "#E57373", "#F06292", "#BA68C8", "#9575CD",
  "#7986CB", "#64B5F6", "#4FC3F7", "#4DD0E1",
  "#4DB6AC", "#81C784", "#AED581", "#DCE775",
  "#FFD54F", "#FFB74D", "#FF8A65", "#A1887F",
]

export function colorFor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0
  }
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length]
}

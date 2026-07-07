/**
 * Discover existing Claude Code sessions for the open vault by reading
 * ~/.claude/projects/<cwd-slug>/<session-uuid>.jsonl transcripts. Read-only:
 * "resume in app" spawns a fresh app-managed continuation via --resume.
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface DiscoveredSession {
  sessionId: string
  adapter: 'claude'
  /** First user message, truncated — the human-readable handle. */
  preview: string
  /** CLI-generated session title (ai-title transcript entry), if present. */
  title: string | null
  mtimeMs: number
  cwd: string
  /** True when the transcript's last message shows an in-progress turn (the
   *  session is generating), from the tail — not just recent file mtime. */
  turnActive: boolean
  /** Latest checklist progress found in the tail (last TodoWrite), if any. */
  steps?: { done: number; total: number }
}

/** stop_reason values that mean the assistant ended its turn (awaiting input). */
const TURN_ENDING = new Set(['end_turn', 'stop_sequence', 'max_tokens'])
/** Only bother reading the tail of sessions touched this recently; anything
 *  older is unambiguously idle, and tail-reading every transcript is wasteful. */
const TAIL_SCAN_WINDOW_MS = 30 * 60_000

/** Claude encodes a project cwd by replacing path separators and dots. */
function cwdSlug(cwd: string): string {
  return cwd.replace(/[/.]/g, '-')
}

export async function discoverClaudeSessions(vaultRoot: string): Promise<DiscoveredSession[]> {
  const dir = path.join(os.homedir(), '.claude', 'projects', cwdSlug(vaultRoot))
  let files: string[]
  try {
    files = await fs.readdir(dir)
  } catch {
    return []
  }

  const sessions: DiscoveredSession[] = []
  for (const file of files) {
    if (!file.endsWith('.jsonl')) continue
    const abs = path.join(dir, file)
    try {
      const stat = await fs.stat(abs)
      const head = await scanHead(abs)
      if (head.preview === null) continue
      // Never surface the TitleService's own naming calls as sessions.
      if (head.preview.startsWith('Name this coding session')) continue
      const tail =
        Date.now() - stat.mtimeMs < TAIL_SCAN_WINDOW_MS
          ? await scanTail(abs, stat.size)
          : { turnActive: false, steps: undefined }
      sessions.push({
        sessionId: path.basename(file, '.jsonl'),
        adapter: 'claude',
        preview: head.preview,
        title: head.title,
        mtimeMs: stat.mtimeMs,
        cwd: vaultRoot,
        turnActive: tail.turnActive,
        ...(tail.steps ? { steps: tail.steps } : {}),
      })
    } catch {
      // unreadable transcript — skip
    }
  }
  sessions.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return sessions
}

async function scanHead(
  transcriptPath: string,
): Promise<{ preview: string | null; title: string | null }> {
  // Transcripts can be large; read only the head.
  const fh = await fs.open(transcriptPath, 'r')
  let title: string | null = null
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0)
    const head = buffer.subarray(0, bytesRead).toString('utf8')
    for (const line of head.split('\n')) {
      if (!line.trim()) continue
      try {
        const entry = JSON.parse(line)
        if (entry.type === 'ai-title' && typeof entry.aiTitle === 'string') {
          title = entry.aiTitle
        }
        if (entry.type === 'user') {
          const content = entry.message?.content
          const text =
            typeof content === 'string'
              ? content
              : Array.isArray(content)
                ? content
                    .filter((b: any) => b.type === 'text')
                    .map((b: any) => b.text)
                    .join(' ')
                : ''
          const cleaned = text.replace(/\s+/g, ' ').trim()
          if (cleaned) {
            const preview = cleaned.length > 120 ? `${cleaned.slice(0, 117)}…` : cleaned
            return { preview, title }
          }
        }
      } catch {
        // partial line at buffer edge — fine
      }
    }
    return { preview: null, title }
  } finally {
    await fh.close()
  }
}

/**
 * Read the tail of a transcript: decide whether the session is mid-turn, and
 * grab the latest checklist progress. Turn state comes from the last
 * meaningful (non-meta) message — an assistant that ended its turn ⇒ idle;
 * anything else (assistant paused for a tool, or a trailing user/tool_result
 * awaiting a reply) ⇒ working. Steps come from the last TodoWrite call seen
 * in the same tail window.
 */
async function scanTail(
  transcriptPath: string,
  size: number,
): Promise<{ turnActive: boolean; steps?: { done: number; total: number } }> {
  const fh = await fs.open(transcriptPath, 'r')
  try {
    const readLen = Math.min(128 * 1024, size)
    const { buffer, bytesRead } = await fh.read(
      Buffer.alloc(readLen),
      0,
      readLen,
      Math.max(0, size - readLen),
    )
    const lines = buffer.subarray(0, bytesRead).toString('utf8').split('\n')
    let turnActive: boolean | null = null
    let steps: { done: number; total: number } | undefined
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim()
      if (!line) continue
      // Cheap pre-filter: only the newest TodoWrite matters.
      const wantTodos = steps === undefined && line.includes('"TodoWrite"')
      if (turnActive !== null && !wantTodos) {
        if (steps !== undefined) break
        continue
      }
      let entry: any
      try {
        entry = JSON.parse(line)
      } catch {
        continue // partial line at the buffer edge, or non-JSON
      }
      if (entry.isMeta || entry.isSidechain) continue
      if (wantTodos && Array.isArray(entry.message?.content)) {
        for (const b of entry.message.content) {
          if (b?.type === 'tool_use' && b.name === 'TodoWrite' && Array.isArray(b.input?.todos)) {
            const todos = b.input.todos
            steps = {
              done: todos.filter((t: any) => t?.status === 'completed').length,
              total: todos.length,
            }
          }
        }
      }
      if (turnActive === null) {
        if (entry.type === 'assistant') turnActive = !TURN_ENDING.has(entry.message?.stop_reason)
        else if (entry.type === 'user') turnActive = true
        // system / ai-title → keep looking backwards for the real last message
      }
    }
    return { turnActive: turnActive ?? false, steps }
  } finally {
    await fh.close()
  }
}

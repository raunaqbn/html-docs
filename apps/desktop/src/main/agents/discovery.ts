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
      const turnActive =
        Date.now() - stat.mtimeMs < TAIL_SCAN_WINDOW_MS ? await scanTailTurnActive(abs, stat.size) : false
      sessions.push({
        sessionId: path.basename(file, '.jsonl'),
        adapter: 'claude',
        preview: head.preview,
        title: head.title,
        mtimeMs: stat.mtimeMs,
        cwd: vaultRoot,
        turnActive,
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
 * Read the tail of a transcript and decide whether the session is mid-turn.
 * Walks entries from the end to the last meaningful (non-meta) message:
 * an assistant that ended its turn ⇒ idle; anything else (assistant paused for
 * a tool, or a trailing user/tool_result awaiting a reply) ⇒ working.
 */
async function scanTailTurnActive(transcriptPath: string, size: number): Promise<boolean> {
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
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i].trim()
      if (!line) continue
      let entry: any
      try {
        entry = JSON.parse(line)
      } catch {
        continue // partial line at the buffer edge, or non-JSON
      }
      if (entry.isMeta || entry.isSidechain) continue
      if (entry.type === 'assistant') return !TURN_ENDING.has(entry.message?.stop_reason)
      if (entry.type === 'user') return true
      // system / ai-title → keep looking backwards for the real last message
    }
    return false
  } finally {
    await fh.close()
  }
}

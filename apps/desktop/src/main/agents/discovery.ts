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
  mtimeMs: number
  cwd: string
}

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
      const preview = await firstUserMessage(abs)
      if (preview === null) continue
      sessions.push({
        sessionId: path.basename(file, '.jsonl'),
        adapter: 'claude',
        preview,
        mtimeMs: stat.mtimeMs,
        cwd: vaultRoot,
      })
    } catch {
      // unreadable transcript — skip
    }
  }
  sessions.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return sessions
}

async function firstUserMessage(transcriptPath: string): Promise<string | null> {
  // Transcripts can be large; read only the head.
  const fh = await fs.open(transcriptPath, 'r')
  try {
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(64 * 1024), 0, 64 * 1024, 0)
    const head = buffer.subarray(0, bytesRead).toString('utf8')
    for (const line of head.split('\n')) {
      if (!line.trim()) continue
      try {
        const entry = JSON.parse(line)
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
          if (cleaned) return cleaned.length > 120 ? `${cleaned.slice(0, 117)}…` : cleaned
        }
      } catch {
        // partial line at buffer edge — fine
      }
    }
    return null
  } finally {
    await fh.close()
  }
}

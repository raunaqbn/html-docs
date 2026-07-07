/**
 * Token-usage accounting, read straight from Claude Code transcripts.
 * Every assistant message carries a `usage` block; streamed chunks repeat the
 * SAME usage under one message id, so sums dedup by id. A per-file cache
 * (keyed by mtime+size) makes the all-time timeline cheap to recompute.
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface UsageTotals {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  messages: number
}

export interface UsageDay extends UsageTotals {
  /** Local date, yyyy-mm-dd. */
  day: string
}

export interface UsageReport {
  totals: UsageTotals
  days: UsageDay[]
  /** Per-session totals, heaviest first. */
  sessions: Array<UsageTotals & { sessionId: string }>
}

const zero = (): UsageTotals => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, messages: 0 })

function add(t: UsageTotals, u: any): void {
  t.input += Number(u.input_tokens) || 0
  t.output += Number(u.output_tokens) || 0
  t.cacheRead += Number(u.cache_read_input_tokens) || 0
  t.cacheWrite += Number(u.cache_creation_input_tokens) || 0
  t.messages++
}

function cwdSlug(cwd: string): string {
  return cwd.replace(/[/.]/g, '-')
}

function localDay(ts: string): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

interface FileUsage {
  totals: UsageTotals
  days: Record<string, UsageTotals>
}

async function parseFileUsage(abs: string): Promise<FileUsage> {
  const totals = zero()
  const days: Record<string, UsageTotals> = {}
  let raw: string
  try {
    raw = await fs.readFile(abs, 'utf8')
  } catch {
    return { totals, days }
  }
  let lastId: string | null = null
  for (const line of raw.split('\n')) {
    if (!line.includes('"usage"')) continue
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      continue
    }
    const msg = entry?.message
    const u = msg?.usage
    if (!u || typeof u.output_tokens !== 'number') continue
    // Streamed chunks repeat the message's usage — count each message once.
    const id = msg.id ?? null
    if (id && id === lastId) continue
    lastId = id
    add(totals, u)
    const day = localDay(entry.timestamp ?? '')
    if (day) {
      days[day] ??= zero()
      add(days[day], u)
    }
  }
  return { totals, days }
}

/** Totals for one session's transcript. */
export async function sessionUsage(vaultRoot: string, sessionId: string): Promise<UsageTotals> {
  const abs = path.join(
    os.homedir(),
    '.claude',
    'projects',
    cwdSlug(vaultRoot),
    `${sessionId}.jsonl`,
  )
  return (await parseFileUsage(abs)).totals
}

interface CacheEntry {
  mtimeMs: number
  size: number
  totals: UsageTotals
  days: Record<string, UsageTotals>
}

/**
 * Usage across every session in this project, bucketed by local day.
 * Parsed files are cached by mtime+size so only active transcripts re-read.
 */
export async function usageReport(vaultRoot: string): Promise<UsageReport> {
  const dir = path.join(os.homedir(), '.claude', 'projects', cwdSlug(vaultRoot))
  const cachePath = path.join(vaultRoot, '.htmldocs', 'usage-cache.json')
  let cache: Record<string, CacheEntry> = {}
  try {
    cache = JSON.parse(await fs.readFile(cachePath, 'utf8'))
  } catch {
    // cold cache
  }

  let files: string[] = []
  try {
    files = (await fs.readdir(dir)).filter((f) => f.endsWith('.jsonl'))
  } catch {
    return { totals: zero(), days: [], sessions: [] }
  }

  const fresh: Record<string, CacheEntry> = {}
  for (const file of files) {
    const abs = path.join(dir, file)
    try {
      const stat = await fs.stat(abs)
      const hit = cache[file]
      if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) {
        fresh[file] = hit
      } else {
        const parsed = await parseFileUsage(abs)
        fresh[file] = { mtimeMs: stat.mtimeMs, size: stat.size, ...parsed }
      }
    } catch {
      // unreadable — skip
    }
  }
  try {
    await fs.mkdir(path.dirname(cachePath), { recursive: true })
    await fs.writeFile(cachePath, JSON.stringify(fresh), 'utf8')
  } catch {
    // cache write is best-effort
  }

  const totals = zero()
  const dayMap = new Map<string, UsageTotals>()
  const sessions: Array<UsageTotals & { sessionId: string }> = []
  for (const [file, e] of Object.entries(fresh)) {
    totals.input += e.totals.input
    totals.output += e.totals.output
    totals.cacheRead += e.totals.cacheRead
    totals.cacheWrite += e.totals.cacheWrite
    totals.messages += e.totals.messages
    if (e.totals.messages > 0) {
      sessions.push({ ...e.totals, sessionId: file.replace(/\.jsonl$/, '') })
    }
    for (const [day, t] of Object.entries(e.days)) {
      const cur = dayMap.get(day) ?? zero()
      cur.input += t.input
      cur.output += t.output
      cur.cacheRead += t.cacheRead
      cur.cacheWrite += t.cacheWrite
      cur.messages += t.messages
      dayMap.set(day, cur)
    }
  }
  sessions.sort((a, b) => b.output + b.input - (a.output + a.input))
  const days = [...dayMap.entries()]
    .map(([day, t]) => ({ day, ...t }))
    .sort((a, b) => a.day.localeCompare(b.day))
  return { totals, days, sessions }
}

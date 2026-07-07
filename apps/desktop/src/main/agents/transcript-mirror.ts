/**
 * Live read-only mirror of a terminal Claude Code session: tails the
 * ~/.claude/projects/<slug>/<sessionId>.jsonl transcript incrementally
 * (byte-offset resume — transcripts reach tens of MB, never re-read) and
 * normalizes entries into chat messages, an activity feed, the latest
 * TodoWrite plan, and the latest plan-mode markdown. Works with zero hooks
 * installed. The jsonl schema is undocumented and CLI-versioned: parsing is
 * strictly skip-unknown-and-continue.
 */

import { createReadStream, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type {
  ActivityEntry,
  ChatMessageSummary,
  MirrorSnapshot,
  PlanStep,
} from '../../shared/ipc-contract'
import { summarizeToolUse } from '../../shared/tool-summaries'

const MESSAGE_CAP = 200
const ACTIVITY_CAP = 50

/** Claude encodes a project cwd by replacing path separators and dots. */
export function cwdSlug(cwd: string): string {
  return cwd.replace(/[/.]/g, '-')
}

export function transcriptPath(cwd: string, sessionId: string): string {
  return path.join(os.homedir(), '.claude', 'projects', cwdSlug(cwd), `${sessionId}.jsonl`)
}

const TODO_STATUS: Record<string, PlanStep['status']> = {
  completed: 'done',
  in_progress: 'doing',
  pending: 'todo',
}

/** stop_reason values that mean the assistant ENDED its turn (now awaiting the
 *  user). Anything else (tool_use, null/streaming) means it's mid-turn. */
const TURN_ENDING = new Set(['end_turn', 'stop_sequence', 'max_tokens'])

/** Prompts that are command echoes / harness plumbing, not the user talking. */
function isPlumbingText(text: string): boolean {
  const t = text.trimStart()
  return (
    t.startsWith('<') || // <command-name>, <local-command-stdout>, <system-reminder>…
    t.startsWith('Caveat:')
  )
}

export class TranscriptMirror {
  private watcher: FSWatcher | null = null
  private offset = 0
  private partial = ''
  private emitTimer: NodeJS.Timeout | null = null

  private title: string | null = null
  private messages: ChatMessageSummary[] = []
  private activity: ActivityEntry[] = []
  private todos: PlanStep[] = []
  /** Checklist from the Task tools, when a session uses them over TodoWrite. */
  private taskItems: { id: string; text: string; status: PlanStep['status'] }[] = []
  private planMarkdown: string | null = null
  private mtimeMs = 0
  /** Content-derived turn state: true while the assistant is mid-turn (last
   *  assistant message paused for a tool, or a user/tool_result awaits a
   *  reply); false once a turn ended (awaiting input). Far more accurate than
   *  file-mtime freshness for "is this session working right now". */
  private turnActive = false

  constructor(
    readonly sessionId: string,
    private readonly file: string,
    private readonly onUpdate: (snap: MirrorSnapshot) => void,
  ) {}

  async open(): Promise<MirrorSnapshot> {
    await this.consumeNew()
    // Poll rather than trust FSEvents: macOS coalesces rapid appends and can
    // sit on events for seconds, which reads as a frozen "live" view. One
    // stat/second on a single file is free and bounds latency at ~1.25 s.
    this.watcher = chokidar.watch(this.file, {
      ignoreInitial: true,
      usePolling: true,
      interval: 1000,
      alwaysStat: true,
    })
    this.watcher.on('change', () => {
      void this.consumeNew().then(() => this.scheduleEmit())
    })
    return this.snapshot()
  }

  async close(): Promise<void> {
    if (this.emitTimer) clearTimeout(this.emitTimer)
    await this.watcher?.close()
    this.watcher = null
  }

  snapshot(): MirrorSnapshot {
    return {
      sessionId: this.sessionId,
      title: this.title,
      messages: this.messages.slice(-MESSAGE_CAP),
      activity: this.activity.slice(-ACTIVITY_CAP),
      todos:
        this.todos.length > 0
          ? this.todos
          : this.taskItems.map((t) => ({ status: t.status, text: t.text })),
      planMarkdown: this.planMarkdown,
      mtimeMs: this.mtimeMs,
      turnActive: this.turnActive,
    }
  }

  /** Debounce bursts of writes into one renderer push. */
  private scheduleEmit(): void {
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.onUpdate(this.snapshot())
    }, 250)
  }

  /** Read from the stored byte offset to EOF and fold in complete lines. */
  private async consumeNew(): Promise<void> {
    let stat
    try {
      stat = await fs.stat(this.file)
    } catch {
      return
    }
    this.mtimeMs = stat.mtimeMs
    if (stat.size < this.offset) {
      // truncated/rotated — start over
      this.offset = 0
      this.partial = ''
      this.messages = []
      this.activity = []
    }
    if (stat.size === this.offset) return

    const start = this.offset
    this.offset = stat.size
    const chunks: Buffer[] = []
    await new Promise<void>((resolve) => {
      createReadStream(this.file, { start, end: stat.size - 1 })
        .on('data', (c) => chunks.push(c as Buffer))
        .on('end', resolve)
        .on('error', () => resolve())
    })
    const text = this.partial + Buffer.concat(chunks).toString('utf8')
    const lines = text.split('\n')
    this.partial = lines.pop() ?? '' // trailing partial line waits for the next write
    for (const line of lines) {
      if (line.trim()) this.foldLine(line)
    }
  }

  private foldLine(line: string): void {
    let entry: any
    try {
      entry = JSON.parse(line)
    } catch {
      return
    }
    try {
      this.foldEntry(entry)
    } catch {
      // unknown/renamed fields in a newer CLI — skip and continue
    }
  }

  private foldEntry(entry: any): void {
    if (entry.isSidechain || entry.isMeta) return

    if (entry.type === 'ai-title' && typeof entry.aiTitle === 'string') {
      this.title = entry.aiTitle
      return
    }

    const ts: string = typeof entry.timestamp === 'string' ? entry.timestamp : new Date().toISOString()

    // Turn state: a user entry (fresh prompt OR tool_result) means the
    // assistant is expected to produce output next → mid-turn. An assistant
    // entry ends the turn only when its stop_reason is a turn-ending one;
    // stop_reason 'tool_use' means it paused to run a tool → still mid-turn.
    if (entry.type === 'user') {
      this.turnActive = true
    } else if (entry.type === 'assistant') {
      this.turnActive = !TURN_ENDING.has(entry.message?.stop_reason)
    }

    if (entry.type === 'user') {
      const content = entry.message?.content
      const text =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content
                .filter((b: any) => b?.type === 'text' && typeof b.text === 'string')
                .map((b: any) => b.text)
                .join('\n')
            : ''
      const cleaned = text.trim()
      if (cleaned && !isPlumbingText(cleaned)) {
        this.pushMessage({ role: 'user', text: cleaned, ts })
      }
      return
    }

    if (entry.type === 'assistant') {
      const content = entry.message?.content
      if (typeof content === 'string' && content.trim()) {
        this.pushMessage({ role: 'assistant', text: content.trim(), ts })
        return
      }
      if (!Array.isArray(content)) return
      for (const block of content) {
        if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
          this.pushMessage({ role: 'assistant', text: block.text.trim(), ts })
        } else if (block?.type === 'tool_use' && typeof block.name === 'string') {
          this.foldToolUse(block.name, block.input ?? {}, ts)
        }
      }
    }
  }

  private foldToolUse(name: string, input: Record<string, any>, ts: string): void {
    this.activity.push({ ts, tool: name, detail: summarizeToolUse(name, input) })
    if (this.activity.length > ACTIVITY_CAP) this.activity = this.activity.slice(-ACTIVITY_CAP)

    if (name === 'TodoWrite' && Array.isArray(input.todos)) {
      this.todos = input.todos.map((t: any) => ({
        status: TODO_STATUS[t?.status] ?? 'todo',
        text: String(t?.content ?? t?.subject ?? ''),
      }))
    }
    // Sessions that track work via the Task tools instead of TodoWrite:
    // TaskCreate appends an item (id = sequential harness number), TaskUpdate
    // mutates one item's status.
    if (name === 'TaskCreate' && typeof input.subject === 'string') {
      this.taskItems.push({
        id: String(this.taskItems.length + 1),
        text: input.subject,
        status: 'todo',
      })
    }
    if (name === 'TaskUpdate' && input.taskId != null) {
      const item = this.taskItems.find((t) => t.id === String(input.taskId))
      if (item && TODO_STATUS[input.status]) item.status = TODO_STATUS[input.status]
    }

    // Plan mode writes/edits ~/.claude/plans/<slug>.md — keep the latest
    // full content as the stage fallback when no canvas hooks are installed.
    const filePath = typeof input.file_path === 'string' ? input.file_path : ''
    if (filePath.includes('.claude/plans/') && filePath.endsWith('.md')) {
      if (name === 'Write' && typeof input.content === 'string') {
        this.planMarkdown = input.content
      } else if (name === 'Edit') {
        // Edits mutate the plan on disk; re-read it lazily (best effort).
        void fs
          .readFile(filePath, 'utf8')
          .then((md) => {
            this.planMarkdown = md
            this.scheduleEmit()
          })
          .catch(() => {})
      }
    }
  }

  private pushMessage(m: ChatMessageSummary): void {
    this.messages.push(m)
    if (this.messages.length > MESSAGE_CAP) this.messages = this.messages.slice(-MESSAGE_CAP)
  }
}

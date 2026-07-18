/**
 * Unified session fleet for Mission Control: merges in-app agent sessions
 * (AgentManager) with terminal-started Claude Code sessions (transcript
 * discovery), enriched with Session Canvas hook state when the vault has
 * the hooks installed (.claude/canvas/state/<sessionId>.json + fleet.json).
 * Watches both sources and pushes change events so the fleet grid is live.
 */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { FleetSessionSummary, StageContent } from '../../shared/ipc-contract'
import type { AgentManager } from './agent-manager'
import { discoverClaudeSessions } from './discovery'
import { cwdSlug } from './transcript-mirror'

/** Staleness backstop: a mid-turn session whose transcript has been silent
 *  longer than this is treated as idle (it likely crashed mid-tool). The
 *  primary "working" signal is the transcript's turn state, not file mtime. */
const WORKING_WINDOW_MS = 180_000

interface CanvasSessionState {
  url?: string
  activity?: Array<{ t: string; tool: string; detail: string }>
}

interface CanvasFleetCard {
  status?: string
  step?: string
  title?: string
  url?: string
  updatedAt?: number
}

export class FleetService {
  private watcher: FSWatcher | null = null
  private debounce: NodeJS.Timeout | null = null
  private onChange: (() => void) | null = null
  private vaultRoot: string | null = null

  constructor(
    private readonly agents: AgentManager,
    private readonly titles?: import('./titles').TitleService,
  ) {}

  setOnChange(fn: () => void): void {
    this.onChange = fn
  }

  async start(vaultRoot: string): Promise<void> {
    await this.stop()
    this.vaultRoot = vaultRoot
    const transcriptsDir = path.join(os.homedir(), '.claude', 'projects', cwdSlug(vaultRoot))
    const canvasStateDir = path.join(vaultRoot, '.claude', 'canvas', 'state')
    this.watcher = chokidar.watch([transcriptsDir, canvasStateDir], {
      ignoreInitial: true,
      depth: 0,
      // Transcripts are appended constantly mid-turn; a small stability
      // window batches bursts without making the fleet feel stale.
      awaitWriteFinish: { stabilityThreshold: 400, pollInterval: 100 },
    })
    const poke = () => {
      if (this.debounce) return
      this.debounce = setTimeout(() => {
        this.debounce = null
        this.onChange?.()
      }, 500)
    }
    this.watcher.on('add', poke).on('change', poke).on('unlink', poke)
  }

  async stop(): Promise<void> {
    if (this.debounce) clearTimeout(this.debounce)
    this.debounce = null
    await this.watcher?.close()
    this.watcher = null
  }

  // ── Canvas hook state (optional enrichment) ──────────────────────────

  private canvasStatePath(sessionId: string): string {
    return path.join(this.vaultRoot!, '.claude', 'canvas', 'state', `${sessionId}.json`)
  }

  private async readCanvasState(sessionId: string): Promise<CanvasSessionState | null> {
    try {
      return JSON.parse(await fs.readFile(this.canvasStatePath(sessionId), 'utf8'))
    } catch {
      return null
    }
  }

  private async readCanvasFleet(): Promise<Record<string, CanvasFleetCard>> {
    try {
      const fleet = JSON.parse(
        await fs.readFile(path.join(this.vaultRoot!, '.claude', 'canvas', 'fleet.json'), 'utf8'),
      )
      return fleet?.sessions ?? {}
    } catch {
      return {}
    }
  }

  // ── The merged list ──────────────────────────────────────────────────

  async list(): Promise<FleetSessionSummary[]> {
    if (!this.vaultRoot) return []
    const [appSessions, allDiscovered, canvasFleet] = await Promise.all([
      this.agents.listSessions(),
      discoverClaudeSessions(this.vaultRoot),
      this.readCanvasFleet(),
    ])

    // Dedupe policy for Mission Control: hide a terminal session only while
    // a RUNNING app record is that same conversation (sessionId match). A
    // fork is a copy — the original stays independent in the terminal and
    // keeps its card — and stopped app records are historical copies that
    // must never hide anything (a resumed-but-never-messaged record keeps
    // the original's sessionId forever).
    const appIds = new Set(
      appSessions.filter((s) => s.running).map((s) => s.sessionId).filter(Boolean) as string[],
    )
    const discovered = allDiscovered.filter((d) => !appIds.has(d.sessionId))

    const out: FleetSessionSummary[] = []

    for (const s of appSessions) {
      out.push({
        origin: 'app',
        key: `app:${s.localId}`,
        localId: s.localId,
        sessionId: s.sessionId,
        // 2-3 word generated name (stable, cached) — falls back to the
        // record title until it lands.
        title:
          this.titles?.nameFor(
            `app:${s.localId}`,
            s.messages.find((m) => m.role === 'user')?.text ?? s.title,
          ) ?? s.title,
        status: s.running ? (s.busy ? 'working' : 'idle') : 'stopped',
        step: s.messages.at(-1)?.text.slice(0, 80) ?? '',
        updatedAtMs: Date.parse(s.messages.at(-1)?.ts ?? s.createdAt) || Date.now(),
        hasCanvas: false,
        canvasUrl: null,
        kind: s.kind,
        adapter: s.adapter,
        model: s.model,
        phase: s.busy
          ? s.kind === 'plan' && !s.planSubmitted
            ? 'planning'
            : 'executing'
          : s.running
            ? 'idle'
            : 'complete',
        rounds:
          s.artifacts?.filter((a) => a.role === 'plan').length ?? (s.planDocId ? 1 : 0),
        ...(() => {
          // Checklist progress: TodoWrite when present, else the Task tools.
          const todos =
            s.todos && s.todos.length > 0
              ? s.todos
              : (s.taskItems ?? []).map((t) => ({ status: t.status }))
          return todos.length > 0
            ? {
                steps: {
                  done: todos.filter((t) => t.status === 'done').length,
                  total: todos.length,
                },
              }
            : {}
        })(),
      })
    }

    const now = Date.now()
    for (const d of discovered) {
      const card = canvasFleet[d.sessionId]
      const state = card ? null : await this.readCanvasState(d.sessionId)
      const lastActivity = state?.activity?.at(-1)
      out.push({
        origin: 'terminal',
        key: `term:${d.sessionId}`,
        localId: null,
        sessionId: d.sessionId,
        // STABLE identity: the 2-3 word generated name (cached forever),
        // falling back to the CLI's ai-title (fixed once written) else the
        // first user message. Never the hooks' live card title — that's a
        // status line and made card names churn confusingly; it stays in
        // `step` below.
        title:
          this.titles?.nameFor(`term:${d.sessionId}`, d.title ?? d.preview) ??
          d.title ??
          d.preview,
        status: d.turnActive && now - d.mtimeMs < WORKING_WINDOW_MS ? 'working' : 'idle',
        step:
          card?.step ??
          (lastActivity ? `${lastActivity.tool} ${lastActivity.detail}`.trim() : d.preview),
        updatedAtMs: d.mtimeMs,
        hasCanvas: Boolean(card?.url || state?.url),
        canvasUrl: card?.url ?? state?.url ?? null,
        kind: 'terminal',
        ...(d.steps ? { steps: d.steps } : {}),
      })
    }

    out.sort((a, b) => b.updatedAtMs - a.updatedAtMs)
    return out
  }

  // ── Stage content (deliverable hero) ─────────────────────────────────

  /**
   * The current deliverable for a terminal session, best source first:
   * hook-written local mirrors (exact HTML the cloud canvas shows), then
   * the debrief mirror, then nothing (the renderer falls back to the
   * transcript's plan markdown).
   */
  async readStage(sessionId: string): Promise<StageContent> {
    const dir = path.join(this.vaultRoot ?? '', '.claude', 'canvas', 'state')
    for (const slot of ['stage', 'debrief'] as const) {
      try {
        const html = await fs.readFile(path.join(dir, `${sessionId}.${slot}.html`), 'utf8')
        // Hooks mirror the canvas verbatim, including its empty-state
        // placeholders — those must not mask the plan-markdown fallback.
        const isPlaceholder = /cv-(stage|debrief)-empty/.test(html)
        if (html.trim() && !isPlaceholder) return { source: slot, html }
      } catch {
        // no mirror for this slot
      }
    }
    return { source: null, html: null }
  }
}

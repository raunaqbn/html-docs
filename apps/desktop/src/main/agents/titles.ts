/**
 * TitleService — short, human session names for Mission Control cards.
 *
 * A card's name is its identity: raw first-messages read terribly ("Draft the
 * plan for: replicate the web ht…"), so each session gets a 2-3 word name
 * generated ONCE by a cheap model call and cached forever in
 * <vault>/.htmldocs/titles.json. Never regenerated, never churned. Fleet
 * falls back to the stable long title until the name lands (then a
 * fleetChanged broadcast repaints the grid).
 */

import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Electron GUI apps don't inherit the shell PATH; check common installs.
const EXTRA_PATH = '/opt/homebrew/bin:/usr/local/bin'
const MAX_CONCURRENT = 4
const MAX_NAME_LEN = 30

const PROMPT_HEAD = [
  'Name this coding session in 2-3 words (max 26 characters).',
  'Title Case, plain words only — no quotes, punctuation, or emoji.',
  'Capture the TOPIC of the work (e.g. "Favorites Filter", "Citron Retheme",',
  '"Release Pipeline"), not the activity ("Fixing Bugs").',
  'Reply with the name ONLY.',
  '',
  "The session's opening request:",
].join('\n')

export class TitleService {
  private root: string | null = null
  private cache = new Map<string, string>()
  /** Keys queued or attempted this app-run — one shot each, no retry storms. */
  private attempted = new Set<string>()
  private queue: Array<{ key: string; seed: string }> = []
  private running = 0
  private loaded = false
  private onChange: (() => void) | null = null

  setOnChange(fn: () => void): void {
    this.onChange = fn
  }

  async start(root: string): Promise<void> {
    this.root = root
    this.cache.clear()
    this.attempted.clear()
    this.queue = []
    this.loaded = false
    try {
      const raw = JSON.parse(await fs.readFile(this.file(), 'utf8'))
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' && v.trim()) this.cache.set(k, v)
      }
    } catch {
      // no cache yet
    }
    this.loaded = true
  }

  private file(): string {
    return path.join(this.root!, '.htmldocs', 'titles.json')
  }

  /** User-chosen name: takes precedence forever (a cache hit blocks any
   *  future generation), persists immediately. Empty clears back to auto. */
  async set(key: string, name: string): Promise<void> {
    const clean = name.trim().slice(0, 40)
    if (clean) this.cache.set(key, clean)
    else this.cache.delete(key)
    await this.persist()
    this.onChange?.()
  }

  /** The cached short name, or null (and queue generation from the seed). */
  nameFor(key: string, seed: string): string | null {
    const hit = this.cache.get(key)
    if (hit) return hit
    if (this.root && this.loaded && seed.trim().length >= 8 && !this.attempted.has(key)) {
      this.attempted.add(key)
      this.queue.push({ key, seed: seed.replace(/\s+/g, ' ').slice(0, 400) })
      this.pump()
    }
    return null
  }

  private pump(): void {
    while (this.running < MAX_CONCURRENT && this.queue.length > 0) {
      const job = this.queue.shift()!
      this.running++
      void this.generate(job).finally(() => {
        this.running--
        this.pump()
      })
    }
  }

  private async generate({ key, seed }: { key: string; seed: string }): Promise<void> {
    const raw = await new Promise<string | null>((resolve) => {
      execFile(
        process.env.HTMLDOCS_CLAUDE_BIN || 'claude',
        ['-p', `${PROMPT_HEAD}\n${seed}`, '--model', 'haiku', '--max-turns', '1'],
        {
          // NEVER the vault root: claude -p writes a transcript for its own
          // run, and a vault cwd would make each naming call appear as a new
          // session in Mission Control — which the titler would then try to
          // name, breeding sessions forever. tmpdir keeps them out of the
          // project's transcript dir (and out of the canvas hooks' reach).
          cwd: os.tmpdir(),
          env: { ...process.env, PATH: `${process.env.PATH}:${EXTRA_PATH}` },
          timeout: 90_000,
        },
        (err, stdout) => resolve(err ? null : String(stdout)),
      )
    })
    const name = raw
      ?.trim()
      .split('\n')[0]
      ?.replace(/^["'`«\s]+|["'`».\s]+$/g, '')
      .trim()
    if (!name || name.length < 3 || name.length > MAX_NAME_LEN || /[<>{}]/.test(name)) return
    this.cache.set(key, name)
    await this.persist()
    this.onChange?.()
  }

  private async persist(): Promise<void> {
    try {
      await fs.mkdir(path.dirname(this.file()), { recursive: true })
      await fs.writeFile(
        this.file(),
        JSON.stringify(Object.fromEntries(this.cache), null, 2),
        'utf8',
      )
    } catch {
      // cache write is best-effort; names regenerate next run if lost
    }
  }
}

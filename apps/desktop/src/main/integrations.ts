import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { PluginInfo, PullRequestInfo, ScheduledTask } from '../shared/ipc-contract'

const CLI_ENV = { ...process.env, PATH: `${process.env.PATH ?? ''}:/opt/homebrew/bin:/usr/local/bin` }

function run(bin: string, args: string[], cwd?: string, timeout = 20_000): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd, timeout, env: CLI_ENV, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      const output = `${stdout}\n${stderr}`.trim()
      resolve({ ok: !error, output: output || (error?.message ?? '') })
    })
  })
}

export async function listPullRequests(root: string): Promise<{ available: boolean; message: string; pullRequests: PullRequestInfo[] }> {
  const result = await run('gh', ['pr', 'list', '--limit', '50', '--json', 'number,title,url,state,isDraft,headRefName,baseRefName,author,updatedAt'], root)
  if (!result.ok) return { available: false, message: result.output || 'GitHub CLI is not available.', pullRequests: [] }
  try {
    const pullRequests = JSON.parse(result.output).map((pr: Record<string, unknown>) => ({
      number: Number(pr.number), title: String(pr.title), url: String(pr.url), state: String(pr.state), isDraft: Boolean(pr.isDraft),
      head: String(pr.headRefName), base: String(pr.baseRefName), author: String((pr.author as Record<string, unknown> | null)?.login ?? 'unknown'), updatedAt: String(pr.updatedAt),
    })) as PullRequestInfo[]
    return { available: true, message: '', pullRequests }
  } catch {
    return { available: false, message: 'GitHub CLI returned an unreadable response.', pullRequests: [] }
  }
}

export async function createPullRequest(root: string, input: { title: string; body: string; base: string; draft: boolean }): Promise<{ ok: boolean; message: string; url: string | null }> {
  const args = ['pr', 'create', '--title', input.title, '--body', input.body, '--base', input.base]
  if (input.draft) args.push('--draft')
  const result = await run('gh', args, root, 60_000)
  const url = result.output.match(/https:\/\/github\.com\/[^\s]+\/pull\/\d+/)?.[0] ?? null
  return { ok: result.ok, message: result.output, url }
}

export async function listPlugins(): Promise<{ available: boolean; message: string; plugins: PluginInfo[] }> {
  const result = await run('claude', ['plugin', 'list', '--json'])
  if (!result.ok) return { available: false, message: result.output || 'Claude Code is not available.', plugins: [] }
  try {
    const plugins = JSON.parse(result.output).map((plugin: Record<string, unknown>) => ({
      id: String(plugin.id), version: String(plugin.version ?? ''), scope: String(plugin.scope ?? 'user'), enabled: Boolean(plugin.enabled),
      installPath: String(plugin.installPath ?? ''),
    })) as PluginInfo[]
    return { available: true, message: '', plugins }
  } catch {
    return { available: false, message: 'Claude Code returned an unreadable plugin list.', plugins: [] }
  }
}

export async function setPluginEnabled(id: string, enabled: boolean): Promise<{ ok: boolean; message: string }> {
  const result = await run('claude', ['plugin', enabled ? 'enable' : 'disable', id])
  return { ok: result.ok, message: result.output }
}

export async function installPlugin(id: string): Promise<{ ok: boolean; message: string }> {
  const result = await run('claude', ['plugin', 'install', id], undefined, 60_000)
  return { ok: result.ok, message: result.output }
}

export class ScheduleService {
  private timer: NodeJS.Timeout | null = null
  private root: string | null = null
  private running = new Set<string>()

  constructor(private readonly onRun: (task: ScheduledTask) => Promise<void>) {}

  async start(root: string): Promise<void> {
    this.root = root
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => void this.tick(), 30_000)
    await this.tick()
  }

  async list(): Promise<ScheduledTask[]> {
    if (!this.root) return []
    try { return JSON.parse(await fs.readFile(this.file(), 'utf8')) as ScheduledTask[] } catch { return [] }
  }

  async save(tasks: ScheduledTask[]): Promise<ScheduledTask[]> {
    if (!this.root) throw new Error('No vault open')
    await fs.mkdir(path.dirname(this.file()), { recursive: true })
    await fs.writeFile(this.file(), JSON.stringify(tasks, null, 2), 'utf8')
    return tasks
  }

  private file(): string { return path.join(this.root!, '.htmldocs', 'schedules.json') }

  private async tick(): Promise<void> {
    const tasks = await this.list()
    const now = new Date()
    const day = now.getDay()
    const stamp = now.toISOString().slice(0, 10)
    let changed = false
    for (const task of tasks) {
      const [hour, minute] = task.time.split(':').map(Number)
      const due = task.enabled && Number.isInteger(hour) && Number.isInteger(minute) && now.getHours() === hour && now.getMinutes() === minute && (task.days.length === 0 || task.days.includes(day)) && task.lastRunOn !== stamp
      if (!due || this.running.has(task.id)) continue
      this.running.add(task.id)
      try { await this.onRun(task); task.lastRunOn = stamp; changed = true } finally { this.running.delete(task.id) }
    }
    if (changed) await this.save(tasks)
  }
}

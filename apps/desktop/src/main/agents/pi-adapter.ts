/**
 * Pi coding-agent adapter. Pi's RPC mode keeps one process alive for a whole
 * conversation and exposes streaming text, tool activity, and persisted
 * session IDs as JSONL over stdin/stdout.
 */

import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AgentAdapter, AgentEvent, AgentImageInput, AgentProcess, AgentStartOpts } from './types'
import { createNdjsonParser } from './ndjson'

const EXTRA_PATH = '/opt/homebrew/bin:/usr/local/bin'

interface PiCommand {
  executable: string
  prefixArgs: string[]
  env: NodeJS.ProcessEnv
}

function findPiCommand(): PiCommand {
  if (process.env.HTMLDOCS_PI_BIN) {
    return { executable: process.env.HTMLDOCS_PI_BIN, prefixArgs: [], env: piEnv() }
  }
  // An unpacked copy is required in packaged Electron apps: a child process
  // cannot execute Pi's CLI from inside app.asar.
  const packagedCli = path.join(
    process.resourcesPath ?? '',
    'app.asar.unpacked',
    'node_modules',
    '@mariozechner',
    'pi-coding-agent',
    'dist',
    'cli.js',
  )
  if (existsSync(packagedCli)) {
    return {
      executable: process.execPath,
      prefixArgs: [packagedCli],
      env: { ...piEnv(), ELECTRON_RUN_AS_NODE: '1' },
    }
  }
  // Pi is bundled as an app dependency, which makes it work without a global
  // install during development. A global `pi` remains a useful fallback.
  const localCandidates = [
    path.join(process.cwd(), 'node_modules', '.bin', 'pi'),
    // `pnpm --filter` normally uses apps/desktop as cwd, but Electron can be
    // launched from the workspace root during development.
    path.join(process.cwd(), 'apps', 'desktop', 'node_modules', '.bin', 'pi'),
  ]
  const local = localCandidates.find(existsSync)
  return { executable: local ?? 'pi', prefixArgs: [], env: piEnv() }
}

const READ_ONLY_TOOLS = ['read', 'grep', 'find', 'ls']

export const piAdapter: AgentAdapter = {
  id: 'pi',

  detect() {
    return new Promise((resolve) => {
      const pi = findPiCommand()
      execFile(pi.executable, [...pi.prefixArgs, '--version'], { env: pi.env }, (err, stdout) => {
        if (err) resolve({ available: false })
        else resolve({ available: true, version: stdout.trim() })
      })
    })
  },

  start(opts: AgentStartOpts): AgentProcess {
    const pi = findPiCommand()
    const args = [...pi.prefixArgs, '--mode', 'rpc']
    if (opts.resumeSessionId) args.push('--session', opts.resumeSessionId)
    if (opts.model) args.push('--model', opts.model)
    if (opts.systemPromptAppend) args.push('--append-system-prompt', opts.systemPromptAppend)
    // Pi has no interactive approval prompt in RPC mode. Its explicit tool
    // allowlist gives Ask/plan sessions a genuinely read-only surface.
    if (opts.permissionMode === 'plan' || opts.permissionMode === 'default' || opts.disallowedTools?.length) {
      args.push('--tools', READ_ONLY_TOOLS.join(','))
    }

    const child = spawn(pi.executable, args, {
      cwd: opts.cwd,
      env: pi.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    const listeners = new Set<(e: AgentEvent) => void>()
    const emit = (e: AgentEvent) => listeners.forEach((cb) => cb(e))
    let sessionId = opts.resumeSessionId ?? ''
    let resultText = ''
    let turnActive = false
    // Pi rejects a bare `prompt` while the agent is streaming; mid-turn sends
    // (frozen-plan corrections, impatient users) must ride the steer queue.
    let streaming = false

    const command = (value: Record<string, unknown>) => {
      if (!child.stdin.writable) return
      child.stdin.write(`${JSON.stringify(value)}\n`)
    }

    child.stdout.on('data', createNdjsonParser((value) => {
      const event = value as Record<string, any>
      if (event.type === 'response' && event.command === 'get_state' && event.success) {
        const id = event.data?.sessionId
        if (typeof id === 'string' && id) {
          sessionId = id
          emit({ type: 'session-started', sessionId, model: event.data?.model?.id })
        }
        return
      }
      // A rejected command would otherwise fail silently — worst of all a
      // rejected `prompt`, which leaves the session stuck "busy" forever.
      if (event.type === 'response' && event.success === false) {
        emit({ type: 'stderr', text: `pi rejected ${event.command}: ${event.error ?? 'unknown error'}` })
        if (event.command === 'prompt') {
          turnActive = false
          emit({ type: 'turn-complete', isError: true, resultText: String(event.error ?? ''), sessionId })
        }
        return
      }
      if (event.type === 'agent_start') {
        streaming = true
        return
      }
      if (event.type === 'message_update' && event.assistantMessageEvent?.type === 'text_delta') {
        const text = event.assistantMessageEvent.delta
        if (typeof text === 'string') emit({ type: 'text-delta', text })
        return
      }
      if (event.type === 'turn_end') {
        const text = assistantText(event.message)
        if (text) {
          resultText += text
          emit({ type: 'assistant-message', text })
        }
        return
      }
      if (event.type === 'tool_execution_start') {
        const toolUseId = typeof event.toolCallId === 'string' ? event.toolCallId : randomUUID()
        emit({
          type: 'tool-use',
          toolName: piToolName(event.toolName),
          toolUseId,
          inputPreview: preview(event.args ?? event.toolName),
          input: structuredInput(event.toolName, event.args, opts.cwd),
        })
        return
      }
      if (event.type === 'tool_execution_end') {
        emit({
          type: 'tool-result',
          toolUseId: typeof event.toolCallId === 'string' ? event.toolCallId : '',
          isError: event.isError === true,
        })
        return
      }
      // `agent_end` can be followed by auto-retry, overflow compaction, or a
      // queued follow-up; `agent_settled` is the real end of the turn. Ending
      // on agent_end marked sessions idle while Pi was still working.
      if (event.type === 'agent_settled') {
        streaming = false
        turnActive = false
        emit({ type: 'turn-complete', isError: false, resultText, sessionId })
        resultText = ''
      }
    }))
    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) emit({ type: 'stderr', text })
    })
    child.on('error', (err) => emit({ type: 'stderr', text: `spawn error: ${err.message}` }))
    child.on('exit', (code) => {
      if (turnActive && code !== 0) emit({ type: 'turn-complete', isError: true, resultText, sessionId })
      emit({ type: 'exit', code })
    })
    // `get_state` gives the persisted Pi session ID used for respawns.
    queueMicrotask(() => command({ type: 'get_state', id: 'htmldocs-state' }))

    return {
      send(text: string, images?: AgentImageInput[]) {
        turnActive = true
        command({
          type: 'prompt',
          message: text,
          ...(streaming ? { streamingBehavior: 'steer' } : {}),
          images: images?.map((image) => ({ type: 'image', data: image.data, mimeType: image.mediaType })),
        })
      },
      interrupt() { command({ type: 'abort' }) },
      kill() { child.stdin.end(); child.kill() },
      onEvent(cb) { listeners.add(cb); return () => listeners.delete(cb) },
    }
  },
}

function piEnv(): NodeJS.ProcessEnv {
  return { ...process.env, PATH: `${process.env.PATH ?? ''}:${EXTRA_PATH}` }
}

function assistantText(message: unknown): string {
  const content = (message as { content?: unknown })?.content
  if (!Array.isArray(content)) return ''
  return content
    .filter((block): block is { type?: string; text?: string } => Boolean(block && typeof block === 'object'))
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('')
}

function piToolName(name: unknown): string {
  const names: Record<string, string> = { read: 'Read', bash: 'Bash', edit: 'Edit', write: 'Write', grep: 'Grep', find: 'Glob', ls: 'LS' }
  return typeof name === 'string' ? (names[name] ?? name) : 'Tool'
}

/** Pi's write/edit take `path` (often relative); the manager's artifact
 *  tracking keys on Claude's `file_path` shape with an absolute path. */
function structuredInput(name: unknown, args: unknown, cwd: string): unknown {
  if (name !== 'write' && name !== 'edit') return undefined
  const obj = (args ?? {}) as Record<string, unknown>
  const raw = typeof obj.path === 'string' ? obj.path : typeof obj.file_path === 'string' ? obj.file_path : null
  if (!raw) return args
  return { ...obj, file_path: path.resolve(cwd, raw) }
}

function preview(input: unknown): string {
  const obj = input as Record<string, unknown> | null
  const picked = obj && (obj.path ?? obj.file_path ?? obj.command ?? obj.pattern)
  const text = typeof picked === 'string' ? picked : JSON.stringify(input)
  return text.length > 80 ? `${text.slice(0, 77)}…` : text
}

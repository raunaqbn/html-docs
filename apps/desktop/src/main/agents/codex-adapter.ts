/**
 * Codex CLI adapter. Unlike Claude's stream-json mode, `codex exec --json`
 * runs one turn per process. A session is continued with `codex exec resume
 * <thread-id>`, so this adapter owns a short-lived child for each `send`.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AgentAdapter, AgentEvent, AgentImageInput, AgentProcess, AgentStartOpts } from './types'
import { createNdjsonParser } from './ndjson'

function findCodexBinary(): string {
  if (process.env.HTMLDOCS_CODEX_BIN) return process.env.HTMLDOCS_CODEX_BIN
  // Prefer the standalone CLI bundled with the ChatGPT desktop app. A global
  // `codex` may be a stale pnpm shim whose absolute target no longer exists;
  // the shim then fails before the agent can emit a useful event.
  const desktopCli = '/Applications/ChatGPT.app/Contents/Resources/codex'
  return existsSync(desktopCli) ? desktopCli : 'codex'
}

const EXTRA_PATH = '/opt/homebrew/bin:/usr/local/bin:/Applications/ChatGPT.app/Contents/Resources'

export const codexAdapter: AgentAdapter = {
  id: 'codex',

  detect() {
    return new Promise((resolve) => {
      execFile(
        findCodexBinary(),
        ['--version'],
        { env: { ...process.env, PATH: `${process.env.PATH}:${EXTRA_PATH}` } },
        (err, stdout) => {
          if (err) resolve({ available: false })
          else resolve({ available: true, version: stdout.trim() })
        },
      )
    })
  },

  start(opts: AgentStartOpts): AgentProcess {
    const listeners = new Set<(e: AgentEvent) => void>()
    const emit = (e: AgentEvent) => listeners.forEach((cb) => cb(e))
    let sessionId = opts.resumeSessionId
    let child: ChildProcess | null = null
    let killed = false

    return {
      send(text: string, images?: AgentImageInput[]) {
        if (child) throw new Error('Codex is still completing the previous turn')
        void runTurn(text, images ?? [])
      },
      interrupt() {
        child?.kill('SIGINT')
      },
      kill() {
        killed = true
        child?.kill()
      },
      onEvent(cb) {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
    }

    async function runTurn(text: string, images: AgentImageInput[]): Promise<void> {
      const imagePaths: string[] = []
      try {
        for (const image of images) {
          const extension = image.mediaType.split('/')[1] || 'png'
          const file = path.join(os.tmpdir(), `htmldocs-codex-${randomUUID()}.${extension}`)
          await fs.writeFile(file, Buffer.from(image.data, 'base64'))
          imagePaths.push(file)
        }
        const isResume = Boolean(sessionId)
        // The whole thread sees the first message, so the system contract
        // only needs to ride the thread-opening turn — resending it on every
        // resume bloated each turn by the full prompt.
        const prompt =
          !isResume && opts.systemPromptAppend
            ? `${opts.systemPromptAppend}\n\nUser message:\n${text}`
            : text
        // `exec resume` has a smaller option surface: no -C/--cd (cwd comes
        // from the child's working directory) and no -s (sandbox rides the
        // `-c sandbox_mode=…` config override instead — verified on 0.144.5).
        const args = isResume ? ['exec', 'resume', sessionId!] : ['exec']
        args.push('--json', '--skip-git-repo-check')
        if (!isResume) args.push('--cd', opts.cwd)
        if (opts.model) args.push('--model', opts.model)
        for (const file of imagePaths) args.push('--image', file)
        // Closest supported equivalents for the desktop's permission modes.
        if (opts.permissionMode === 'bypassPermissions') {
          args.push('--dangerously-bypass-approvals-and-sandbox')
        } else {
          const sandbox =
            opts.permissionMode === 'plan' || opts.permissionMode === 'default' || opts.disallowedTools?.length
              ? 'read-only'
              : 'workspace-write'
          if (isResume) args.push('-c', `sandbox_mode="${sandbox}"`)
          else args.push('--sandbox', sandbox)
        }
        args.push(prompt)

        killed = false
        const childProcess = spawn(findCodexBinary(), args, {
          cwd: opts.cwd,
          env: { ...process.env, PATH: `${process.env.PATH}:${EXTRA_PATH}` },
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        child = childProcess
        let resultText = ''
        let sawFailure = false
        let stderr = ''
        childProcess.stdout.on('data', createNdjsonParser((value) => {
          const event = value as Record<string, any>
          if (event.type === 'thread.started' && typeof event.thread_id === 'string') {
            sessionId = event.thread_id
            emit({ type: 'session-started', sessionId })
          } else if (event.type === 'item.completed') {
            const item = event.item ?? {}
            if (item.type === 'agent_message' && typeof item.text === 'string') {
              resultText += item.text
              emit({ type: 'assistant-message', text: item.text })
            } else if (item.type === 'command_execution') {
              emit({
                type: 'tool-use', toolName: 'Bash', toolUseId: item.id ?? randomUUID(),
                inputPreview: preview(item.command ?? item), input: item.command ? { command: item.command } : undefined,
              })
              emit({ type: 'tool-result', toolUseId: item.id ?? '', isError: item.exit_code != null && item.exit_code !== 0 })
            } else if (item.type === 'file_change') {
              // Normalize to the Claude tool vocabulary (Write/Edit +
              // input.file_path) so Codex edits feed the plan rail, artifact
              // ledger, and frozen-plan guard like every other agent.
              for (const change of item.changes ?? []) {
                if (typeof change?.path !== 'string') continue
                const abs = path.resolve(opts.cwd, change.path)
                const toolUseId = `${item.id ?? randomUUID()}:${change.path}`
                emit({
                  type: 'tool-use',
                  toolName: change.kind === 'add' ? 'Write' : 'Edit',
                  toolUseId,
                  inputPreview: preview(abs),
                  input: { file_path: abs },
                })
                emit({ type: 'tool-result', toolUseId, isError: item.status === 'failed' })
              }
            }
          } else if (event.type === 'turn.failed' || event.type === 'error') {
            sawFailure = true
            const message = event.error?.message ?? event.message
            if (typeof message === 'string') emit({ type: 'stderr', text: message })
          } else if (event.type === 'turn.completed') {
            emit({ type: 'turn-complete', isError: sawFailure, resultText, sessionId: sessionId ?? '' })
          }
        }))
        childProcess.stderr.on('data', (chunk: Buffer) => {
          const message = chunk.toString('utf8').trim()
          if (message) {
            stderr = `${stderr}\n${message}`.slice(-600)
            emit({ type: 'stderr', text: message })
          }
        })
        childProcess.on('error', (error: Error) => {
          emit({ type: 'stderr', text: `spawn error: ${error.message}` })
        })
        await new Promise<void>((resolve) => childProcess.on('exit', (code: number | null) => {
          if (child === childProcess) child = null
          if (code !== 0 && !killed) {
            emit({ type: 'turn-complete', isError: true, resultText: stderr, sessionId: sessionId ?? '' })
          }
          emit({ type: 'exit', code })
          resolve()
        }))
      } catch (error) {
        emit({ type: 'stderr', text: error instanceof Error ? error.message : String(error) })
        emit({ type: 'turn-complete', isError: true, resultText: '', sessionId: sessionId ?? '' })
      } finally {
        await Promise.all(imagePaths.map((file) => fs.rm(file, { force: true }).catch(() => undefined)))
      }
    }
  },
}

function preview(input: unknown): string {
  const text = typeof input === 'string' ? input : JSON.stringify(input)
  return text.length > 80 ? `${text.slice(0, 77)}…` : text
}

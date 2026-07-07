/**
 * Claude Code CLI adapter. Long-lived `claude -p` process with stream-json
 * on both stdin and stdout: one process serves the whole conversation;
 * each user message is an NDJSON line; `result` events mark turn ends.
 *
 * Verified against claude 2.1.170:
 *   {"type":"system","subtype":"init",...,"session_id":"…"}
 *   {"type":"stream_event","event":{...anthropic stream events...}}
 *   {"type":"assistant","message":{content:[{type:"text"|"tool_use",...}]}}
 *   {"type":"user","message":{content:[{type:"tool_result",...}]}}
 *   {"type":"result","subtype":"success"|"error_*",...}
 */

import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type { AgentAdapter, AgentEvent, AgentProcess, AgentStartOpts } from './types'
import { createNdjsonParser } from './ndjson'

function findClaudeBinary(): string {
  // Electron GUI apps don't inherit the shell PATH; check common installs.
  return process.env.HTMLDOCS_CLAUDE_BIN || 'claude'
}

const EXTRA_PATH = '/opt/homebrew/bin:/usr/local/bin'

/** Tools whose full input feeds the plan rail / stage tracking. */
const STRUCTURED_INPUT_TOOLS = new Set(['TodoWrite', 'Write', 'Edit'])

export const claudeAdapter: AgentAdapter = {
  id: 'claude',

  detect() {
    return new Promise((resolve) => {
      execFile(
        findClaudeBinary(),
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
    const args = [
      '-p',
      '--verbose',
      '--input-format',
      'stream-json',
      '--output-format',
      'stream-json',
      '--include-partial-messages',
    ]
    // bypassPermissions maps to the dedicated flag (the reliable way to skip
    // every gate in headless -p), all other modes to --permission-mode.
    if (opts.permissionMode === 'bypassPermissions') {
      args.push('--dangerously-skip-permissions')
    } else {
      args.push('--permission-mode', opts.permissionMode)
    }
    if (opts.allowedTools?.length) args.push('--allowedTools', opts.allowedTools.join(','))
    if (opts.disallowedTools?.length) args.push('--disallowedTools', opts.disallowedTools.join(','))
    // --fork-session: branch a copy instead of erroring when the original
    // session is still running (e.g. live in a terminal). -p resumes mint a
    // new session id either way, so this only removes the running-lock.
    if (opts.resumeSessionId) args.push('--resume', opts.resumeSessionId, '--fork-session')
    if (opts.model) args.push('--model', opts.model)
    if (opts.systemPromptAppend) args.push('--append-system-prompt', opts.systemPromptAppend)

    const child: ChildProcessWithoutNullStreams = spawn(findClaudeBinary(), args, {
      cwd: opts.cwd,
      env: { ...process.env, PATH: `${process.env.PATH}:${EXTRA_PATH}` },
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const listeners = new Set<(e: AgentEvent) => void>()
    const emit = (e: AgentEvent) => {
      for (const cb of listeners) cb(e)
    }

    child.stdout.on(
      'data',
      createNdjsonParser((value) => {
        const msg = value as Record<string, any>
        switch (msg.type) {
          case 'system':
            if (msg.subtype === 'init') {
              emit({ type: 'session-started', sessionId: msg.session_id, model: msg.model })
            }
            break
          case 'stream_event': {
            const ev = msg.event
            if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
              emit({ type: 'text-delta', text: ev.delta.text })
            }
            break
          }
          case 'assistant': {
            const content: any[] = msg.message?.content ?? []
            const text = content
              .filter((b) => b.type === 'text')
              .map((b) => b.text)
              .join('')
            if (text) emit({ type: 'assistant-message', text })
            for (const block of content) {
              if (block.type === 'tool_use') {
                emit({
                  type: 'tool-use',
                  toolName: block.name,
                  toolUseId: block.id,
                  inputPreview: previewToolInput(block.name, block.input),
                  input: STRUCTURED_INPUT_TOOLS.has(block.name) ? block.input : undefined,
                })
              }
            }
            break
          }
          case 'user': {
            const content: any[] = msg.message?.content ?? []
            for (const block of content) {
              if (block.type === 'tool_result') {
                emit({
                  type: 'tool-result',
                  toolUseId: block.tool_use_id,
                  isError: block.is_error === true,
                })
              }
            }
            break
          }
          case 'result':
            emit({
              type: 'turn-complete',
              isError: msg.is_error === true,
              resultText: typeof msg.result === 'string' ? msg.result : '',
              sessionId: msg.session_id,
              costUsd: msg.total_cost_usd,
              durationMs: msg.duration_ms,
            })
            break
        }
      }),
    )

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8').trim()
      if (text) emit({ type: 'stderr', text })
    })

    child.on('exit', (code) => emit({ type: 'exit', code }))
    child.on('error', (err) => {
      emit({ type: 'stderr', text: `spawn error: ${err.message}` })
      emit({ type: 'exit', code: -1 })
    })

    return {
      send(text: string, images) {
        // Anthropic content-block order: images first, then the text prompt.
        const content: Array<Record<string, unknown>> = []
        for (const img of images ?? []) {
          content.push({
            type: 'image',
            source: { type: 'base64', media_type: img.mediaType, data: img.data },
          })
        }
        content.push({ type: 'text', text })
        child.stdin.write(
          JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n',
        )
      },
      interrupt() {
        child.kill('SIGINT')
      },
      kill() {
        child.stdin.end()
        child.kill()
      },
      onEvent(cb) {
        listeners.add(cb)
        return () => listeners.delete(cb)
      },
    }
  },
}

function previewToolInput(toolName: string, input: unknown): string {
  const obj = (input ?? {}) as Record<string, unknown>
  const pick =
    (obj.file_path as string) ||
    (obj.path as string) ||
    (obj.command as string) ||
    (obj.pattern as string) ||
    (obj.description as string) ||
    ''
  const text = String(pick)
  return text.length > 80 ? `${text.slice(0, 77)}…` : text || toolName
}

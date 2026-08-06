/**
 * OpenAI Chat-Completions compatible transport. Meta Model API, OpenRouter,
 * and many self-hosted runtimes use this shape.
 *
 * Ordinary API sessions are conversational. A Docsmith session can opt into
 * two document-scoped tools; those tools can touch only the bound HTML file,
 * never the rest of the vault.
 */
import { randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { AgentAdapter, AgentEvent, AgentImageInput, AgentProcess, AgentStartOpts } from './types'

export type OpenAiCompatibleConfig = { endpoint: string; model: string; apiKey: string }

type ToolCall = {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

type Message =
  | { role: 'system' | 'user'; content: unknown }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; content: string; tool_call_id: string }

const DOC_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'read_document',
      description: 'Read the complete, latest HTML for the document currently open with Docsmith.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_document',
      description:
        'Edit the current document by replacing one exact, unique HTML fragment. ' +
        'Use read_document first. Preserve data-editable-region and data-htmldocs-id attributes. ' +
        'For insertions, replace a nearby closing tag with the new HTML followed by that closing tag.',
      parameters: {
        type: 'object',
        properties: {
          old_text: { type: 'string', description: 'Exact HTML fragment currently in the document.' },
          new_text: { type: 'string', description: 'Replacement HTML fragment.' },
        },
        required: ['old_text', 'new_text'],
        additionalProperties: false,
      },
    },
  },
] as const

function normalizedEndpoint(value: string): string {
  const endpoint = value.trim().replace(/\/$/, '')
  if (!/^https?:\/\//i.test(endpoint)) throw new Error('Provider endpoint must start with https:// or http://')
  return endpoint.endsWith('/chat/completions') ? endpoint : `${endpoint}/chat/completions`
}

function preview(value: string): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  return compact.length > 140 ? `${compact.slice(0, 137)}…` : compact
}

function scopedDocumentPath(opts: AgentStartOpts): string | null {
  if (!opts.documentPath) return null
  const root = path.resolve(opts.cwd)
  const target = path.resolve(opts.documentPath)
  const relative = path.relative(root, target)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative) || path.extname(target) !== '.html') {
    throw new Error('Docsmith API tools require one HTML document inside the active vault')
  }
  return target
}

export function openAiCompatibleAdapter(config: OpenAiCompatibleConfig): AgentAdapter {
  return {
    id: 'openai-compatible',
    async detect() {
      return { available: Boolean(config.apiKey), version: config.apiKey ? config.model : undefined }
    },
    start(opts: AgentStartOpts): AgentProcess {
      const listeners = new Set<(event: AgentEvent) => void>()
      const emit = (event: AgentEvent) => listeners.forEach((listener) => listener(event))
      const history: Message[] = opts.systemPromptAppend
        ? [{ role: 'system', content: opts.systemPromptAppend }]
        : []
      const documentPath = scopedDocumentPath(opts)
      const sessionId = `api-${randomUUID()}`
      let controller: AbortController | null = null
      let stopped = false
      queueMicrotask(() => emit({ type: 'session-started', sessionId, model: opts.model ?? config.model }))

      const executeTool = async (call: ToolCall): Promise<string> => {
        if (!documentPath) return JSON.stringify({ error: 'Document tools are not enabled for this session.' })
        const toolUseId = call.id || `tool-${randomUUID()}`
        let args: Record<string, unknown>
        try {
          args = call.function.arguments ? JSON.parse(call.function.arguments) : {}
        } catch {
          args = {}
        }

        if (call.function.name === 'read_document') {
          emit({
            type: 'tool-use',
            toolName: 'Read',
            toolUseId,
            inputPreview: `Read ${path.basename(documentPath)}`,
            input: { file_path: documentPath },
          })
          try {
            const html = await fs.readFile(documentPath, 'utf8')
            emit({ type: 'tool-result', toolUseId, isError: false })
            return html
          } catch (error) {
            emit({ type: 'tool-result', toolUseId, isError: true })
            return JSON.stringify({ error: error instanceof Error ? error.message : String(error) })
          }
        }

        if (call.function.name === 'edit_document') {
          const oldText = typeof args.old_text === 'string' ? args.old_text : ''
          const newText = typeof args.new_text === 'string' ? args.new_text : ''
          emit({
            type: 'tool-use',
            toolName: 'Edit',
            toolUseId,
            inputPreview: `Edit ${path.basename(documentPath)}: “${preview(oldText)}” → “${preview(newText)}”`,
            input: { file_path: documentPath, old_string: oldText, new_string: newText },
          })
          try {
            if (!oldText) throw new Error('old_text must not be empty')
            const html = await fs.readFile(documentPath, 'utf8')
            const first = html.indexOf(oldText)
            if (first === -1) throw new Error('old_text was not found; read the document again and retry')
            if (html.indexOf(oldText, first + oldText.length) !== -1) {
              throw new Error('old_text is not unique; include more surrounding HTML and retry')
            }
            await fs.writeFile(documentPath, `${html.slice(0, first)}${newText}${html.slice(first + oldText.length)}`, 'utf8')
            emit({ type: 'tool-result', toolUseId, isError: false })
            return JSON.stringify({ ok: true })
          } catch (error) {
            emit({ type: 'tool-result', toolUseId, isError: true })
            return JSON.stringify({ error: error instanceof Error ? error.message : String(error) })
          }
        }

        emit({ type: 'tool-result', toolUseId, isError: true })
        return JSON.stringify({ error: `Unknown tool: ${call.function.name}` })
      }

      const run = async (text: string, images?: AgentImageInput[]) => {
        if (controller) throw new Error('A response is already streaming')
        controller = new AbortController()
        const content: unknown = images?.length
          ? [
              ...images.map((image) => ({
                type: 'image_url',
                image_url: { url: `data:${image.mediaType};base64,${image.data}` },
              })),
              { type: 'text', text },
            ]
          : text
        history.push({ role: 'user', content })
        let result = ''
        try {
          const endpoint = normalizedEndpoint(config.endpoint)
          const headers: Record<string, string> = {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          }
          if (new URL(endpoint).hostname.endsWith('openrouter.ai')) {
            headers['HTTP-Referer'] = 'https://html-docs.com'
            headers['X-OpenRouter-Title'] = 'HTML Docs Desktop'
          }

          // Continue through tool calls until the model produces its user-facing answer.
          for (let toolRound = 0; toolRound < 12; toolRound++) {
            const response = await fetch(endpoint, {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                model: opts.model ?? config.model,
                messages: history,
                stream: true,
                ...(documentPath ? { tools: DOC_TOOLS, tool_choice: 'auto' } : {}),
              }),
            })
            if (!response.ok || !response.body) {
              const detail = await response.text().catch(() => '')
              throw new Error(`Provider returned ${response.status}${detail ? `: ${detail.slice(0, 260)}` : ''}`)
            }

            const decoder = new TextDecoder()
            const calls = new Map<number, ToolCall>()
            let pending = ''
            let answer = ''
            const consumeLine = (line: string) => {
              if (!line.startsWith('data:')) return
              const payload = line.slice(5).trim()
              if (!payload || payload === '[DONE]') return
              try {
                const json = JSON.parse(payload) as {
                  choices?: Array<{
                    delta?: {
                      content?: string
                      tool_calls?: Array<{
                        index: number
                        id?: string
                        type?: 'function'
                        function?: { name?: string; arguments?: string }
                      }>
                    }
                  }>
                }
                const delta = json.choices?.[0]?.delta
                if (delta?.content) {
                  answer += delta.content
                  result += delta.content
                  emit({ type: 'text-delta', text: delta.content })
                }
                for (const part of delta?.tool_calls ?? []) {
                  const current = calls.get(part.index) ?? {
                    id: part.id ?? '',
                    type: 'function' as const,
                    function: { name: '', arguments: '' },
                  }
                  if (part.id) current.id = part.id
                  if (part.function?.name) current.function.name += part.function.name
                  if (part.function?.arguments) current.function.arguments += part.function.arguments
                  calls.set(part.index, current)
                }
              } catch {
                // Providers may add non-JSON SSE metadata; it is not chat text.
              }
            }

            for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
              pending += decoder.decode(chunk, { stream: true })
              const lines = pending.split('\n')
              pending = lines.pop() ?? ''
              for (const line of lines) consumeLine(line)
            }
            pending += decoder.decode()
            if (pending) consumeLine(pending)

            const toolCalls = [...calls.entries()].sort(([a], [b]) => a - b).map(([, call]) => call)
            if (!toolCalls.length) {
              if (answer) history.push({ role: 'assistant', content: answer })
              if (result) emit({ type: 'assistant-message', text: result })
              emit({ type: 'turn-complete', isError: false, resultText: result, sessionId })
              return
            }

            history.push({ role: 'assistant', content: answer || null, tool_calls: toolCalls })
            if (answer) {
              result += '\n\n'
              emit({ type: 'text-delta', text: '\n\n' })
            }
            for (const call of toolCalls) {
              const toolResult = await executeTool(call)
              history.push({ role: 'tool', content: toolResult, tool_call_id: call.id })
            }
          }
          throw new Error('Docsmith exceeded the tool-call limit for one message')
        } catch (error) {
          if (!stopped && (error as Error).name !== 'AbortError') {
            const message = error instanceof Error ? error.message : String(error)
            emit({ type: 'stderr', text: message })
            emit({ type: 'turn-complete', isError: true, resultText: message, sessionId })
          } else if (!stopped) {
            emit({ type: 'turn-complete', isError: false, resultText: result, sessionId })
          }
        } finally {
          controller = null
        }
      }

      return {
        send(text, images) { void run(text, images) },
        interrupt() { controller?.abort() },
        kill() { stopped = true; controller?.abort(); emit({ type: 'exit', code: 0 }) },
        onEvent(callback) { listeners.add(callback); return () => listeners.delete(callback) },
      }
    },
  }
}

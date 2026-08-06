/**
 * OpenAI Chat-Completions compatible transport. OpenRouter uses this exact
 * shape, as do OpenAI-compatible gateways and many self-hosted runtimes.
 *
 * This is intentionally a conversational provider lane: it streams text and
 * images into the visual harness, but never pretends it can run local shell
 * tools. Claude Code remains the local code-execution adapter.
 */
import { randomUUID } from 'node:crypto'
import type { AgentAdapter, AgentEvent, AgentImageInput, AgentProcess, AgentStartOpts } from './types'

export type OpenAiCompatibleConfig = { endpoint: string; model: string; apiKey: string }
type Message = { role: 'system' | 'user' | 'assistant'; content: unknown }

function normalizedEndpoint(value: string): string {
  const endpoint = value.trim().replace(/\/$/, '')
  if (!/^https?:\/\//i.test(endpoint)) throw new Error('Provider endpoint must start with https:// or http://')
  return endpoint.endsWith('/chat/completions') ? endpoint : `${endpoint}/chat/completions`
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
      const sessionId = `api-${randomUUID()}`
      let controller: AbortController | null = null
      let stopped = false
      queueMicrotask(() => emit({ type: 'session-started', sessionId, model: opts.model ?? config.model }))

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
          const response = await fetch(endpoint, {
            method: 'POST',
            headers,
            signal: controller.signal,
            body: JSON.stringify({ model: opts.model ?? config.model, messages: history, stream: true }),
          })
          if (!response.ok || !response.body) {
            const detail = await response.text().catch(() => '')
            throw new Error(`Provider returned ${response.status}${detail ? `: ${detail.slice(0, 260)}` : ''}`)
          }
          const decoder = new TextDecoder()
          let pending = ''
          for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
            pending += decoder.decode(chunk, { stream: true })
            const lines = pending.split('\n')
            pending = lines.pop() ?? ''
            for (const line of lines) {
              if (!line.startsWith('data:')) continue
              const payload = line.slice(5).trim()
              if (!payload || payload === '[DONE]') continue
              try {
                const json = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> }
                const delta = json.choices?.[0]?.delta?.content
                if (delta) {
                  result += delta
                  emit({ type: 'text-delta', text: delta })
                }
              } catch {
                // Providers may add non-JSON SSE metadata; it is not chat text.
              }
            }
          }
          if (result) {
            history.push({ role: 'assistant', content: result })
            emit({ type: 'assistant-message', text: result })
          }
          emit({ type: 'turn-complete', isError: false, resultText: result, sessionId })
        } catch (error) {
          if (!stopped && (error as Error).name !== 'AbortError') {
            const message = error instanceof Error ? error.message : String(error)
            emit({ type: 'stderr', text: message })
            emit({ type: 'turn-complete', isError: true, resultText: message, sessionId })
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

/**
 * OpenRouter gateway — the single egress point for every chat-completion request
 * this app makes to OpenAI- and Anthropic-hosted models.
 *
 * Why: all LLM traffic goes through one gateway so there is one key, one billing
 * surface, and models can be swapped without touching integration code. Do not
 * reintroduce `https://api.openai.com` / `https://api.anthropic.com` call sites.
 *
 * What OpenRouter does NOT serve (these stay on direct provider endpoints — see
 * the exemption list in docs/openrouter-gateway.md):
 *   - embeddings           (`lib/ai/embeddings.ts`)
 *   - audio transcriptions (`app/api/transcribe/route.ts`)
 *   - the OpenAI Realtime API (`app/api/realtime/*`, `lib/realtime/*`)
 *
 * Two shape constraints worth knowing before you add a call site:
 *   1. OpenRouter implements Chat Completions ONLY. It has no Responses API and
 *      no Anthropic-native Messages API. So: always use `.chat(model)` from the
 *      AI SDK provider below — the bare `provider(model)` callable in
 *      @ai-sdk/openai v2 defaults to the Responses API and will 404 here.
 *   2. Anthropic's native `thinking: { type: 'adaptive' }` is not accepted.
 *      Reasoning is requested with `reasoning: { effort }` or
 *      `reasoning: { max_tokens }`; for Claude, `effort` is converted to a
 *      thinking budget derived from the request's `max_tokens`, so `max_tokens`
 *      must stay strictly above the intended budget or the answer comes back
 *      empty with `finish_reason: "length"`.
 *
 * Server-only: reads the API key.
 */

import 'server-only'

import { createOpenAI } from '@ai-sdk/openai'

export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
export const OPENROUTER_CHAT_URL = `${OPENROUTER_BASE_URL}/chat/completions`

/** Attribution — shows up in the openrouter.ai rankings for this app. */
const SITE_URL = process.env.OPENROUTER_SITE_URL || 'https://www.html-docs.com'
const SITE_TITLE = 'HTML Docs'

export function openrouterApiKey(): string | undefined {
  return process.env.OPENROUTER_API_KEY?.trim() || undefined
}

export function isOpenRouterConfigured(): boolean {
  return Boolean(openrouterApiKey())
}

/**
 * Throwing accessor for call sites that cannot proceed without the gateway.
 * Deliberately does NOT fall back to a direct provider key: a silent fallback
 * would route traffic off the gateway, which is the one thing this module exists
 * to prevent. Set OPENROUTER_API_KEY in every deployment environment.
 */
export function requireOpenRouterApiKey(): string {
  const key = openrouterApiKey()
  if (!key) {
    throw new Error(
      'OPENROUTER_API_KEY is not configured. All model traffic routes through OpenRouter; set this in the deployment environment.',
    )
  }
  return key
}

/**
 * Normalize a model id to an OpenRouter slug.
 *
 * OpenRouter namespaces every model by vendor (`openai/gpt-4o`,
 * `anthropic/claude-opus-4-8`), but the existing OPENAI_MODEL / ANTHROPIC_MODEL
 * env vars in this repo hold bare ids. Anything that already carries a `/` (or a
 * `:online` / `:free` suffix on top of one) is passed through untouched so an
 * operator can set a fully-qualified slug from any vendor.
 */
export function toOpenRouterModel(
  modelId: string,
  defaultVendor: 'openai' | 'anthropic',
): string {
  const id = modelId.trim()
  if (!id) throw new Error('Model id is empty.')
  return id.includes('/') ? id : `${defaultVendor}/${id}`
}

/**
 * Append the `:online` suffix that enables OpenRouter's server-side web search.
 * This is a shortcut for `plugins: [{ id: 'web' }]`. Note it is billed per
 * request on top of token cost, and — unlike OpenAI's provider-defined
 * `webSearch` tool — results are injected into the prompt rather than surfaced
 * as a tool call, so there is no tool part in the response stream.
 */
export function withWebSearch(slug: string): string {
  return slug.endsWith(':online') ? slug : `${slug}:online`
}

/** Headers for a raw `fetch` against OPENROUTER_CHAT_URL. */
export function openrouterHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${requireOpenRouterApiKey()}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': SITE_URL,
    'X-OpenRouter-Title': SITE_TITLE,
  }
}

/**
 * AI SDK provider pointed at OpenRouter. Built per call rather than at module
 * scope so the key is read at request time (env is not guaranteed populated at
 * import time in every runtime).
 */
export function openrouterProvider() {
  return createOpenAI({
    baseURL: OPENROUTER_BASE_URL,
    apiKey: requireOpenRouterApiKey(),
    headers: {
      'HTTP-Referer': SITE_URL,
      'X-OpenRouter-Title': SITE_TITLE,
    },
  })
}

/**
 * The one way to get a language model for `generateText` / `streamText`.
 * Always Chat Completions — see constraint (1) in the module header.
 */
export function openrouterChatModel(
  modelId: string,
  options: { defaultVendor?: 'openai' | 'anthropic'; webSearch?: boolean } = {},
) {
  const slug = toOpenRouterModel(modelId, options.defaultVendor ?? 'openai')
  return openrouterProvider().chat(options.webSearch ? withWebSearch(slug) : slug)
}

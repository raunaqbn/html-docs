/**
 * Public-build LLM implementation: Vercel AI SDK + @ai-sdk/openai.
 *
 * This is the ONLY place in the codebase that may import directly
 * from `ai` or `@ai-sdk/openai` (besides the symmetric impl/meta
 * directory when it lands). Enforced by ESLint
 * `no-restricted-imports` outside lib/llm/impl/.
 */

import { openai } from '@ai-sdk/openai'
import type { Tool } from 'ai'

import type { LLMAdapter, LLMCapability } from '../../types'

// Re-export the SDK primitives. The public adapter shape is whatever
// the Vercel AI SDK exposes; the meta adapter will re-export the same
// names from `@nest/llm/server` (which itself wraps the Vercel AI SDK).
export {
  streamText,
  generateText,
  convertToModelMessages,
  tool,
  stepCountIs,
} from 'ai'
export type { UIMessage, LanguageModel, Tool } from 'ai'

/**
 * Per-capability model selection.
 *
 * `OPENAI_MODEL` env override applies to chat / refine / review for
 * backward compatibility with the pre-adapter deployment — every
 * non-vision call site used to honour the env var with a per-site
 * fallback. Vision stays on gpt-4o since the prompt is tuned for it
 * and the original code hard-coded that model too.
 *
 * When the meta impl lands, capability tags map to Claude / Llama
 * equivalents per the migration plan (chat→claude-sonnet-4.5,
 * vision→llama4-maverick, etc.).
 */
function modelIdFor(capability: LLMCapability): string {
  const envOverride = process.env.OPENAI_MODEL?.trim()
  switch (capability) {
    case 'chat':
      return envOverride || 'gpt-5.5'
    case 'refine':
      return envOverride || 'gpt-4.1-mini'
    case 'review':
      return envOverride || 'gpt-4o'
    case 'vision':
      return 'gpt-4o'
  }
}

export const llm: LLMAdapter = {
  getModel(capability) {
    return openai(modelIdFor(capability))
  },
  webSearchTool(): Tool {
    return openai.tools.webSearch({})
  },
}

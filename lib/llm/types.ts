/**
 * Shared contract for every LLM adapter implementation.
 *
 * Both impl/public (Vercel AI SDK + @ai-sdk/openai) and the future
 * impl/meta (@nest/llm) must satisfy this interface. Call sites only
 * depend on this shape, never on a vendor SDK directly.
 *
 * See lib/llm/README.md for the full adapter contract.
 */

import type { LanguageModel, Tool } from 'ai'

/**
 * Capability tags map to concrete model ids inside each adapter
 * implementation. Adding a new capability is a contract change —
 * update both impls together.
 *
 * - `chat`   long-form streaming conversation (Docsmith in-doc + create)
 * - `refine` lightweight non-streaming HTML rewrite (region refine via /api/refine)
 * - `review` moderate-cost analytical task (comment-driven refine, single-comment Q&A)
 * - `vision` image-input page extraction (PDF → HTML)
 */
export type LLMCapability = 'chat' | 'refine' | 'review' | 'vision'

export interface LLMAdapter {
  /** Returns a model instance for the given capability. */
  getModel(capability: LLMCapability): LanguageModel
  /**
   * Returns a provider-defined web search tool, or null if the
   * provider doesn't support one. Callers wire the result into
   * `tools: { webSearch: llm.webSearchTool() }` — pass through verbatim.
   */
  webSearchTool(): Tool | null
}

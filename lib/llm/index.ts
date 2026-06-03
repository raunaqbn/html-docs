/**
 * LLM adapter dispatcher.
 *
 * Phase 0 (current): public impl only. The barrel re-exports
 * everything from impl/public so call sites import from a stable
 * internal boundary (`@/lib/llm`) instead of `@ai-sdk/openai` / `ai`
 * directly.
 *
 * Phase 3 (planned): swap to a conditional dispatch on DEPLOY_TARGET:
 *
 *   const impl = process.env.DEPLOY_TARGET === 'meta'
 *     ? await import('./impl/meta')
 *     : await import('./impl/public')
 *   export const { llm, streamText, generateText, ... } = impl
 *
 * Both impl/public and impl/meta will export the same named values
 * and types (LLMAdapter contract in types.ts).
 *
 * See lib/llm/README.md for the adapter rules.
 */

export * from './impl/public'

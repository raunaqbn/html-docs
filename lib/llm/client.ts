/**
 * LLM adapter — client-side barrel.
 *
 * Use this in client components (e.g. chat panels) that need
 * `useChat` or `DefaultChatTransport`. Server routes and server
 * actions should import from `@/lib/llm` instead.
 *
 * See lib/llm/README.md for the adapter contract.
 */

export * from './impl/public/client'

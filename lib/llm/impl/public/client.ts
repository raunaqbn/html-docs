/**
 * Client-side public LLM exports.
 *
 * The React hooks (`useChat`) and the streaming transport
 * (`DefaultChatTransport`) live here, separated from server-side
 * primitives so server-only modules don't pull React into the
 * server bundle.
 *
 * When impl/meta lands, it ships its own client.ts that re-exports
 * the equivalent @nest/llm client surface (per the plan,
 * `@nest/llm` is API-compatible with the Vercel AI SDK).
 */

'use client'

export { useChat } from '@ai-sdk/react'
export { DefaultChatTransport } from 'ai'

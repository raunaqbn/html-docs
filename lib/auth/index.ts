/**
 * Auth adapter dispatcher.
 *
 * Phase 0 (current): public impl only. Server actions, route
 * handlers, and Server Components call `getViewer()` from this
 * barrel instead of `supabase.auth.getUser()` directly.
 *
 * Phase 1 (planned): swap to a conditional dispatch on DEPLOY_TARGET,
 * matching the lib/db/ and lib/llm/ patterns:
 *
 *   const impl = process.env.DEPLOY_TARGET === 'meta'
 *     ? await import('./impl/meta')   // @nest/intern-auth
 *     : await import('./impl/public') // Supabase
 *   export const { getViewer } = impl
 *
 * Client-side reactive auth (the `useViewer` hook) and sign-out are
 * separate concerns — they live in `lib/auth/client.ts` (planned).
 * The session-refresh middleware (`lib/supabase/middleware.ts`) is
 * also out of scope here; on meta it gets replaced by `proxy.ts`.
 *
 * See lib/auth/README.md for the contract and progress.
 */

export * from './impl/public'
export type * from './types'

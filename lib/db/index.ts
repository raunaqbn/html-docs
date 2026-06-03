/**
 * DB adapter dispatcher.
 *
 * Phase 0 (current): public impl only. The barrel re-exports
 * everything from impl/public so call sites import from a stable
 * internal boundary (`@/lib/db`) instead of `@supabase/*` directly.
 *
 * Phase 2 (planned): swap to a conditional dispatch on DEPLOY_TARGET,
 * matching the lib/llm/ pattern:
 *
 *   const impl = process.env.DEPLOY_TARGET === 'meta'
 *     ? await import('./impl/meta')   // @nest/drizzle-xdb
 *     : await import('./impl/public') // @supabase/*
 *   export const { db } = impl
 *
 * Both impl/public and impl/meta export a `db: DBAdapter` (see types.ts).
 *
 * See lib/db/README.md for the adapter contract and migration plan.
 */

export * from './impl/public'
export type * from './types'

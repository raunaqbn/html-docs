# Auth adapter

Third adapter from the [two-target migration plan](/Users/raunaqnaidu/.claude/plans/golden-beaming-sparrow.md). Same shape as [`lib/llm/`](../llm/README.md) and [`lib/db/`](../db/README.md).

## Layout

```
lib/auth/
├── index.ts              ← server barrel (re-exports impl/public)
├── types.ts              ← Viewer + AuthAdapter contracts
└── impl/
    ├── public/
    │   └── index.ts      ← Supabase auth (cookie session)
    └── meta/             ← lands in Phase 1 — @nest/intern-auth OIDC
```

## The Viewer shape

```ts
interface Viewer {
  id: string                  // uuid on public · fbid on meta
  email: string | null
  displayName: string | null  // public: user_metadata.display_name · meta: name suffix
  fullName: string | null     // public: user_metadata.full_name · meta: name
}
```

Same shape on both targets. Call sites never branch on target.

## Usage

```ts
import { getViewer } from '@/lib/auth'

export async function someServerAction() {
  const viewer = await getViewer()
  if (!viewer) return { ok: false, error: 'Not signed in.' }
  // viewer.id is the stable identity to pass into db.* calls
}
```

## What's out of scope for this adapter (handled elsewhere)

- **Client-side reactive auth.** `lib/auth-context.tsx` consumes `@supabase/ssr` directly via the browser client. Lives separately because it's a streaming subscription (`onAuthStateChange`) not a one-shot fetch. Will get its own `lib/auth/client.ts` barrel later.
- **Session-refresh middleware.** `lib/supabase/middleware.ts` runs the cookie-refresh dance on every request. Public-specific; on meta the equivalent is `proxy.ts` calling `@nest/intern-auth`. Migrate that as part of the Nest scaffolding work, not this adapter.
- **Sign-out.** `app/auth/sign-out/route.ts` calls `supabase.auth.signOut()`. Public-only; on meta the user logs out by clearing their CAT at the X2P edge. Defer until a meta need arises.

## Migration progress

| Layer                       | Migrated | Notes                                |
|-----------------------------|----------|--------------------------------------|
| `lib/actions/*` (10 files)  | ✓        | this PR — phase-0-auth-adapter       |
| `app/api/*` route handlers  | —        | next PR                              |
| `app/.../page.tsx` Server Components | — | next PR                              |
| `lib/auth-context.tsx`      | —        | requires `lib/auth/client.ts`        |
| `lib/supabase/middleware.ts` | —       | Nest scaffold replaces it            |
| `app/auth/sign-out/route.ts` | —       | defer                                |

## Build-time dispatch (planned, Phase 1)

```ts
// lib/auth/index.ts (Phase 1)
const impl = process.env.DEPLOY_TARGET === 'meta'
  ? await import('./impl/meta')   // @nest/intern-auth
  : await import('./impl/public') // @supabase/ssr

export const { getViewer } = impl
```

The meta impl will wrap `@nest/intern-auth`:

```ts
// lib/auth/impl/meta/index.ts (planned)
import { getInternAuthUser } from '@nest/intern-auth/server'

export async function getViewer(): Promise<Viewer | null> {
  const user = await getInternAuthUser()
  if (!user) return null
  return {
    id: user.unencoded_id,           // FBID as string
    email: user.email,
    displayName: user.full_name?.split(' ')[0] ?? null,
    fullName: user.full_name ?? null,
  }
}
```

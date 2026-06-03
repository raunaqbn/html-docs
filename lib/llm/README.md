# LLM adapter

The first adapter from the [two-target migration plan](/Users/raunaqnaidu/.claude/plans/golden-beaming-sparrow.md). Lets the public (Vercel + OpenAI) and meta (Nest + `@nest/llm`) builds share the same call sites.

## Layout

```
lib/llm/
├── index.ts                ← server barrel (re-exports impl/public for now)
├── client.ts               ← client barrel (useChat, transports)
├── types.ts                ← shared LLMAdapter contract + capability tags
└── impl/
    ├── public/
    │   ├── index.ts        ← Vercel AI SDK + @ai-sdk/openai
    │   └── client.ts       ← @ai-sdk/react useChat + ai DefaultChatTransport
    └── meta/               ← lands in Phase 3 — @nest/llm
```

## Rules

1. **Nothing outside `lib/llm/impl/` may import `@ai-sdk/openai`, `@ai-sdk/react`, or `ai` directly.** Enforced by `scripts/check-adapter-boundaries.sh` (lightweight stand-in for ESLint `no-restricted-imports` until the project gets a working ESLint config).
2. **Server code** imports from `@/lib/llm`. **Client components** import from `@/lib/llm/client`.
3. **Models are selected by capability**, not by hard-coded id. Pass `llm.getModel('chat')` rather than `openai('gpt-5.5')`. The impl maps capability → concrete model id and is the only place model strings live.

## Capability tags

| Tag      | Use case                                                  | Public default     |
|----------|-----------------------------------------------------------|--------------------|
| `chat`   | Streaming Docsmith conversation (in-doc and create)       | gpt-5.5            |
| `refine` | Lightweight non-streaming HTML rewrite (`/api/refine`)    | gpt-4.1-mini       |
| `review` | Moderate-cost analytical task (comment AI: refine + Q&A)  | gpt-4o             |
| `vision` | Image-input page extraction (PDF → HTML)                  | gpt-4o (hardcoded) |

`OPENAI_MODEL` env override applies to chat / refine / review (preserves pre-adapter behavior); vision is pinned to gpt-4o because the prompt is tuned for it.

## Build-time dispatch (planned, Phase 3)

Today `lib/llm/index.ts` just re-exports `impl/public`. In Phase 3 it becomes:

```ts
const impl = process.env.DEPLOY_TARGET === 'meta'
  ? await import('./impl/meta')
  : await import('./impl/public')

export const { llm, streamText, generateText, convertToModelMessages, tool, stepCountIs } = impl
export type { UIMessage, LanguageModel } from './types'
```

`DEPLOY_TARGET` defaults to `public` (Vercel build). Set to `meta` in the Nest app config. Next.js tree-shakes the unused branch so the Vercel bundle ships zero `@nest/*` and the Nest bundle ships zero `@ai-sdk/*`.

The meta impl will map capability tags to internal models:

| Tag      | Meta default          |
|----------|-----------------------|
| `chat`   | claude-sonnet-4.5     |
| `refine` | claude-haiku-4.5      |
| `review` | claude-sonnet-4.5     |
| `vision` | llama4-maverick       |

Tool definitions (`proposeEdits`, `insertBlocks`, `webSearch`, `createDocument`) stay identical — Plugboard normalizes tool calling across providers.

## Migration checklist for future adapters

Use this as the template when scaffolding `lib/db`, `lib/auth`, `lib/storage`, `lib/realtime`:

1. Create `lib/<name>/types.ts` with the shared interface.
2. Create `lib/<name>/impl/public/index.ts` that wraps the current vendor SDK and satisfies the interface.
3. Create `lib/<name>/index.ts` that `export * from './impl/public'`.
4. Update every call site to import from `@/lib/<name>` instead of the vendor SDK.
5. Add the boundary check to `scripts/check-adapter-boundaries.sh`.
6. (Client-side only) Create matching `client.ts` files if the SDK has React hooks.

## What's NOT yet wrapped

The following call sites talk directly to `https://api.openai.com/v1/chat/completions` via `fetch` (not via the AI SDK), so the import boundary doesn't catch them. They get wrapped in **Phase 3** when the meta impl needs vision capability:

- `lib/pdf/vision-convert.ts` — PDF → HTML vision pipeline
- `lib/export/google-docs-html.ts` — Google Docs export fallback
- `lib/actions/documents.ts` — `beautifyDocument`, `refineDocument`, `generateFromText`

For Phase 0 these stay as raw fetch (no behavior change). When Phase 3 lands, route them through `llm.getModel('vision' | 'refine')` and the abstraction holds.

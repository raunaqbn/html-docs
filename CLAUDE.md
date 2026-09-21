# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

HTML-Docs is a collaborative HTML document editor. Users import static HTML, which gets broken into editable regions rendered in a Shadow DOM, with real-time collaboration via Liveblocks and persistence in Supabase (PostgreSQL).

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase (Auth + DB), Liveblocks, shadcn/ui + Radix UI

## Commands

```bash
pnpm dev              # Dev server on localhost:3000
pnpm build            # Production build
pnpm lint             # ESLint
pnpm exec tsc --noEmit  # Type check
```

Package manager is **pnpm**. No test framework is configured.

## Architecture

### Region-Based Editing Model

The core concept: imported HTML is split into independently editable **regions** (block-level elements like p, h1-h6, div, li, td, th, blockquote, etc.).

1. **Import:** `lib/html-parser.ts` uses Cheerio to parse HTML → produces `shellHtml` (with `{{region-xxx}}` placeholders) + a `regions` map (region_key → content)
2. **Storage:** `documents` table holds the shell HTML; `editable_regions` table holds each region's content separately
3. **Rendering:** `components/shadow-dom-viewer.tsx` renders in a Shadow DOM for style isolation, replaces placeholders with actual content, makes each region `contenteditable`
4. **Sync:** Liveblocks `LiveMap<string, string>` broadcasts region edits in real-time. On blur/debounce, content persists to Supabase

### Key Files

- **`components/shadow-dom-viewer.tsx`** — Shadow DOM renderer, contenteditable region handling, comment highlights, remote sync DOM patching
- **`components/document-viewer.tsx`** — Main editor UI wrapping ShadowDomViewer with toolbar, panels, share dialog
- **`lib/html-parser.ts`** — Cheerio-based HTML parser producing shell + regions
- **`lib/interactive-patterns.ts`** — Restores interactivity (accordions, tabs, carousels, etc.) for imported HTML
- **`lib/actions/documents.ts`** — Server actions for document/region CRUD. Uses `fetchAllRegions()` with pagination for docs with 1000+ regions
- **`lib/actions/comments.ts`** — Comment server actions (tree-structured threads)
- **`liveblocks.config.ts`** — Liveblocks Presence/Storage type definitions
- **`app/api/liveblocks-auth/route.ts`** — Liveblocks auth endpoint (room ID = document ID)

### Routes

- `/` — Landing page (redirects to `/documents` if authenticated)
- `/documents` — Dashboard listing user's documents
- `/documents/[id]` — Authenticated document editor
- `/d/[id]` — Public/shared document view
- `/auth/login`, `/auth/sign-up` — Auth pages (Supabase OAuth)

### Real-Time Collaboration (pluggable backend)

Region sync has two interchangeable backends, selected at module load by `COLLAB_BACKEND` in `lib/collab-backend.ts` (env: `NEXT_PUBLIC_COLLAB_BACKEND`, default `supabase`, set to `liveblocks` to switch back):

- **`supabase`** (default) — `hooks/use-supabase-regions.ts` subscribes to `postgres_changes` on `editable_regions` (filtered by `document_id`). Persistence already flows through `updateRegion`, so the DB write is what fans out to peers; the hook only suppresses the echo of its own write. No Liveblocks Room is mounted. Live cursors/avatars (Liveblocks-only today) are disabled in this mode. **Requires `editable_regions` in the `supabase_realtime` publication** — run `scripts/sql/editable_regions_realtime.sql`.
- **`liveblocks`** — `hooks/use-liveblocks-regions.ts` uses Room + `LiveMap` storage and adds presence (cursor position, selected region, name/color). Room ID = `document-<id>`. Auth endpoint at `/api/liveblocks-auth`.

`hooks/use-collaborative-regions.ts` is the dispatcher; both impls share one signature. The chosen hook is a stable binding (rules-of-hooks safe). `DocumentViewer` only mounts `<Room>` and the presence UI in liveblocks mode.

### Database (Supabase PostgreSQL)

Core tables: `documents`, `editable_regions`, `document_comments`, `document_collaborators`, `document_suggestions`, `document_versions`, `users`.

**Important column names to verify before using:**
- `document_comments` uses `user_id` and `user_name` (NOT `author_id`)
- `users` uses `display_name` (NOT `name`)
- RLS is **enabled per deployment**, not globally off. `scripts/sql/soc2_security_hardening.sql`
  turns RLS on for *every* table in `public` and writes policies for only a
  named subset — any table it doesn't name is server-only and rejects browser
  -role writes. Check the target database before assuming either way, and note
  that a table with no policy is still reachable from a **trigger** fired by a
  browser-role write: such trigger functions must be `security definer` or the
  write that fired them rolls back (see `scripts/sql/document_events.sql`).

### Pagination Requirement

Documents can have 1000+ regions. Supabase caps query results at 1000 rows. Always use `fetchAllRegions()` from `lib/actions/documents.ts` which fetches in 1000-row pages. Region inserts are batched to stay under the ~1MB request body limit.

## Environment Variables

Required: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `LIVEBLOCKS_SECRET_KEY`, `POSTGRES_URL`. Stored in `.env.local` (never committed).

Optional: `NEXT_PUBLIC_COLLAB_BACKEND` — `supabase` (default) or `liveblocks`. Selects the real-time region-sync backend (see Real-Time Collaboration). `LIVEBLOCKS_SECRET_KEY` is only needed when set to `liveblocks`.

## LLM Traffic Routes Through OpenRouter

All chat-completion requests to OpenAI- and Anthropic-hosted models go through
OpenRouter via `lib/ai/openrouter.ts`. Requires `OPENROUTER_API_KEY`. Never add a
call site that hits `https://api.openai.com` or `https://api.anthropic.com`
directly, and never use the bare `openai(model)` helper from `@ai-sdk/openai` — it
defaults to the Responses API, which OpenRouter does not implement. Use
`openrouterChatModel()`.

Three workloads are exempt because OpenRouter does not serve them, and still need
`OPENAI_API_KEY`: embeddings (`lib/ai/embeddings.ts`), Whisper transcription
(`app/api/transcribe/route.ts`), and the Realtime API (`app/api/realtime/*`,
`lib/realtime/*`). Each is marked `GATEWAY EXEMPTION` in code. Meta/Muse and
OpenInfer are separate vendors and keep direct integrations.

Full details, including the Claude `reasoning` translation and the web-search
mechanism change, are in `docs/openrouter-gateway.md`.

## Build Notes

- `next.config.mjs` ignores TypeScript build errors (`ignoreBuildErrors: true`)
- Images are unoptimized (`unoptimized: true`)
- Tailwind v4 uses the PostCSS plugin (`@tailwindcss/postcss`), not the classic config file
- Server external packages: `@tailwindcss/oxide`, `lightningcss`

## Deployment

Vercel. PRs go to `main` branch: `gh pr create --base main --title "..." --body "..."`

## Default Workflow

After completing any task, always commit and push the changes:

```bash
git add <changed files>
git commit -m "description of changes"
git push
```

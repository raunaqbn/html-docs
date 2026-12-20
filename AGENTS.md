# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Project Overview

webdocs is a collaborative HTML document editor. Imported HTML becomes editable regions in a Shadow DOM. Supabase provides persistence and default realtime sync. Liveblocks is optional.

**Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase (Auth + DB), Liveblocks, shadcn/ui + Radix UI

## Commands

```bash
pnpm dev              # Dev server on localhost:3000
pnpm build            # Production build
pnpm lint             # ESLint
pnpm typecheck        # Root TypeScript project
pnpm test             # Web, desktop, and shared package tests
```

Use Node.js 24 and the **pnpm** version pinned in package.json. Tests use the Node test runner with tsx.

## Architecture

### Region-Based Editing Model

The core concept: imported HTML is split into independently editable **regions** (block-level elements like p, h1-h6, div, li, td, th, blockquote, etc.).

1. **Import:** `lib/html-parser.ts` uses Cheerio to parse HTML → produces `shellHtml` (with `{{region-xxx}}` placeholders) + a `regions` map (region_key → content)
2. **Storage:** `documents` table holds the shell HTML; `editable_regions` table holds each region's content separately
3. **Rendering:** `components/shadow-dom-viewer.tsx` renders in a Shadow DOM for style isolation, replaces placeholders with actual content, makes each region `contenteditable`
4. **Sync:** Edits persist to Supabase on blur or debounce. Supabase Realtime or Liveblocks distributes updates to peers.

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
- RLS depends on the deployment. Review `scripts/sql/soc2_security_hardening.sql` and verify the policies on the database in use. The service-role client bypasses RLS and requires explicit server-side authorization.

### Pagination Requirement

Documents can have 1000+ regions. Supabase caps query results at 1000 rows. Always use `fetchAllRegions()` from `lib/actions/documents.ts` which fetches in 1000-row pages. Region inserts are batched to stay under the ~1MB request body limit.

## Environment Variables

Tests and public previews run without credentials. To enable accounts and storage, fill in the Supabase section of `.env.example` in a local `.env.local` (never committed).

Optional: `NEXT_PUBLIC_COLLAB_BACKEND` — `supabase` (default) or `liveblocks`. Selects the real-time region-sync backend (see Real-Time Collaboration). `LIVEBLOCKS_SECRET_KEY` is only needed when set to `liveblocks`.

## Build Notes

- Next.js checks TypeScript during production builds.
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

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

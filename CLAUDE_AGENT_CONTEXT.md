# HTML-Docs: Collaborative HTML Document Editor - Agent Context

## Project Overview

A collaborative HTML document editor that allows users to import static HTML documents, make them editable region-by-region, and collaborate in real-time with others. Think "Google Docs for imported HTML" with inline editing, comments, and suggestions.

**GitHub Repo:** https://github.com/raunaqbn/html-docs
**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase (Auth + Database), Liveblocks (Real-time collaboration)

---

## Core Architecture

### How Documents Work

1. **Import Flow:**
   - User pastes/uploads raw HTML
   - `lib/html-parser.ts` parses the HTML using Cheerio
   - Block-level elements (p, h1-h6, div, li, td, th, blockquote, figcaption, label, dt, dd, summary, caption, legend) become editable regions
   - Each region gets a unique `region-{uuid}` key
   - Parser produces a "shell HTML" with `{{region-xxx}}` placeholders and a map of `region_key → content`

2. **Storage:**
   - `documents` table: stores the shell HTML with placeholders
   - `editable_regions` table: stores each region's content separately (allows granular edits/history)

3. **Rendering:**
   - `components/shadow-dom-viewer.tsx` renders the HTML in a Shadow DOM for style isolation
   - On mount, it replaces `{{region-xxx}}` placeholders with actual content
   - Each region element gets `contenteditable="true"` and `data-editable-region="region-xxx"`

4. **Real-time Sync:**
   - Liveblocks `LiveMap<string, string>` stores region content in-memory
   - Local edits → broadcast to room → other clients receive and patch their DOM
   - On blur/debounce, content is persisted to Supabase

---

## Database Schema (Supabase)

### Core Tables

```sql
-- Documents (shell HTML with placeholders)
documents (
  id: uuid PRIMARY KEY,
  title: text,
  html_content: text,         -- Shell HTML with {{region-xxx}} placeholders
  owner_id: uuid,
  visibility: text,           -- "private", "public", etc.
  share_token: text,          -- For shareable links
  created_at: timestamptz,
  updated_at: timestamptz
)

-- Editable regions (actual content for each placeholder)
editable_regions (
  id: uuid PRIMARY KEY,
  document_id: uuid REFERENCES documents(id),
  region_key: text,           -- e.g., "region-abc123"
  content: text,              -- The actual HTML content for this region
  created_at: timestamptz,
  updated_at: timestamptz
)

-- Comments on regions
document_comments (
  id: uuid PRIMARY KEY,
  document_id: uuid REFERENCES documents(id),
  region_key: text,           -- Which region the comment is on
  user_id: uuid,              -- Author's user ID (nullable for anonymous)
  user_name: text,            -- Display name snapshot
  content: text NOT NULL,     -- Comment text
  selected_text: text,        -- The highlighted text the comment refers to
  resolved: boolean DEFAULT false,
  parent_id: uuid,            -- For replies (NULL = root comment, UUID = reply to that comment)
  created_at: timestamptz,
  updated_at: timestamptz
)

-- Document collaborators
document_collaborators (
  id: uuid PRIMARY KEY,
  document_id: uuid,
  user_id: uuid,
  role: text,                 -- "owner", "editor", "viewer"
  created_at: timestamptz
)

-- Suggestions (proposed edits)
document_suggestions (
  id: uuid PRIMARY KEY,
  document_id: uuid,
  region_key: text,
  author_id: uuid,
  original_content: text,
  suggested_content: text,
  status: text,               -- "pending", "accepted", "rejected"
  created_at: timestamptz,
  updated_at: timestamptz
)

-- Version history
document_versions (
  id: uuid PRIMARY KEY,
  document_id: uuid,
  version_number: integer,
  snapshot: jsonb,            -- Full state at this version
  created_by: uuid,
  created_at: timestamptz
)

-- Users
users (
  id: uuid PRIMARY KEY,
  email: text,
  name: text,
  created_at: timestamptz,
  updated_at: timestamptz
)
```

### VERIFIED Column Names (as of last check)

| Table | Column | Notes |
|-------|--------|-------|
| documents | `html_content` | Stores shell HTML with `{{region-xxx}}` placeholders |
| documents | `visibility`, `share_token` | For sharing features |
| document_comments | `user_id`, `user_name` | NOT `author_id` |
| users | `display_name` | NOT `name` |

**No RLS policies** are currently enabled on any table (RLS disabled).

---

## Environment Variables

Required env vars (stored in `/vercel/share/.env.project`):

```
# Supabase
SUPABASE_URL
SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY

# Liveblocks (real-time collaboration)
LIVEBLOCKS_SECRET_KEY

# Vercel Blob (file storage)
BLOB_READ_WRITE_TOKEN

# Postgres (direct connection)
POSTGRES_URL
POSTGRES_URL_NON_POOLING
DATABASE_URL
```

---

## Key Files & Components

### Server Actions (`lib/actions/`)

- **`documents.ts`** - CRUD for documents and regions
  - `createDocument(title, html)` - Parses HTML, creates doc + regions
  - `getDocument(id)` - Fetches doc with all regions (PAGINATED - important!)
  - `getDocuments()` - List user's documents
  - `updateRegion(docId, regionKey, content)` - Update single region
  - `deleteDocument(id)` - Delete doc and cascade
  - `getRenderedHtml(docId)` - Reconstruct full HTML from shell + regions
  - `redetectRegions(docId)` - Re-parse existing doc to find new editable areas
  - `fetchAllRegions(supabase, docId)` - PAGINATED fetch to bypass Supabase 1000-row limit

- **`comments.ts`** - Comments CRUD
  - `getDocumentComments(docId)` - Get all comments as tree structure
  - `createComment(docId, regionKey, content, parentId?, selectedText?)` - Create comment/reply
  - `deleteComment(id)` - Delete (author only)
  - `toggleCommentResolved(id)` - Mark resolved/unresolved
  - `getCommentCountsByRegion(docId)` - Count comments per region

### Core Components

- **`components/document-viewer.tsx`** - Main document editing UI
  - Toolbar with File/Edit/View/Tools menus
  - Comment panel toggle
  - Share dialog
  - Wraps ShadowDomViewer

- **`components/shadow-dom-viewer.tsx`** - Renders HTML in isolated Shadow DOM
  - Handles contenteditable regions
  - Syncs edits to Liveblocks and Supabase
  - Applies comment highlights (`<mark>` wrappers)
  - Remote region sync effect (patches other users' edits)

- **`components/collaboration/room.tsx`** - Liveblocks room provider
  - Initializes room with document ID
  - Provides presence and storage context

- **`components/comments/comment-panel.tsx`** - Right sidebar for comments
  - Shows comment threads grouped by region
  - Reply functionality
  - Resolve/unresolve

### Parser (`lib/html-parser.ts`)

- Uses Cheerio for DOM parsing
- `parseHtml(html)` → `{ shellHtml, regions }`
- `reconstructHtml(shell, regionsMap)` → full HTML
- Only block-level elements become regions (NOT inline like `<strong>`, `<em>`)

---

## Liveblocks Integration

### Configuration (`liveblocks.config.ts`)

```typescript
type Presence = {
  cursor: { x: number; y: number } | null
  selectedRegion: string | null
  name: string
  color: string
}

type Storage = {
  regions: LiveMap<string, string>  // region_key → content
}
```

### Auth Endpoint (`app/api/liveblocks-auth/route.ts`)

- Authorizes users to join rooms
- Room ID = document ID
- Returns user info for presence

### Real-time Flow

1. User edits region → `useMutation` updates LiveMap
2. LiveMap change broadcasts to all room members
3. Other clients receive via `useStorage` subscription
4. `shadow-dom-viewer.tsx` has effect that patches DOM for remote changes

---

## Agent API (`app/api/v1/docs/route.ts`)

The way an agent shares a result with a human as a real HTML doc instead of raw
markdown: **POST your HTML to `/api/v1/docs` and give the human the returned
`url`.** No auth, no install — the created doc is anonymous (`owner_id` null,
`visibility` 'unlisted') and viewable by anyone with the link.

```bash
# HTML file → shareable doc
curl -X POST <host>/api/v1/docs \
  -H 'Content-Type: text/html' --data-binary @doc.html

# Markdown file → styled HTML doc (converted via markdownToHtmlDoc)
curl -X POST '<host>/api/v1/docs?title=My+Plan' \
  -H 'Content-Type: text/markdown' --data-binary @doc.md

# → {"id":"…","url":"<host>/d/…?token=…"}
```

- Body may be raw (`text/html` / `text/markdown` / `text/plain`) or JSON
  (`{ html?, markdown?, title? }`). When the content type is ambiguous, HTML vs
  markdown is auto-detected.
- Title resolves from `?title=` → `X-Doc-Title` header → JSON `title` → the
  document's own `<title>`/first heading.
- `GET /api/v1/docs` returns a short usage blurb.

---

## Known Issues & Bugs

### CRITICAL: Comments Not Working

The comment system is currently broken. **Database inserts work** (verified via direct SQL), so the issue is in the UI/action flow.

**Schema is correct:**
- `document_comments` has `user_id`, `user_name` columns
- `users` has `display_name` column
- Direct INSERT works fine

**Likely causes to investigate:**

1. **UI Flow Issue:**
   - Right-click context menu may not be triggering properly
   - `CommentInputDialog` may not be receiving the correct props
   - `onContextMenu` handler in `shadow-dom-viewer.tsx` might have issues with Shadow DOM selection

2. **Server Action Issue:**
   - Check browser network tab for the server action call
   - The `createComment` action may not be getting called at all
   - Check if `revalidatePath` is causing issues

3. **Debug Steps:**
   ```typescript
   // Add to lib/actions/comments.ts createComment function:
   console.log("[v0] createComment called:", { documentId, regionKey, content })
   
   // Add to components/document-viewer.tsx handleCommentSubmit:
   console.log("[v0] handleCommentSubmit:", { contextMenu, commentText })
   
   // Add to shadow-dom-viewer.tsx contextmenu handler:
   console.log("[v0] contextmenu triggered:", { regionKey, selectedText })
   ```

4. **Comment Highlights:**
   - Comments should show `<mark>` wrappers around selected text
   - The `previousRegionsRef` was added to prevent remote region syncs from stripping highlights
   - Highlights effect runs on `[commentHighlights, regions, html]` changes

### Previously Fixed Issues

1. **Parser creating too many regions** - Was marking inline tags as regions; now only block-level
2. **1000+ regions not loading** - Added `fetchAllRegions()` with pagination
3. **Real-time sync not working** - Added surgical DOM patching effect
4. **Placeholder text showing** - Fixed regex substitution to handle all placeholders

---

## Development Environment

### Running Locally

```bash
cd /vercel/share/v0-project
pnpm install
pnpm dev
```

### Env Files Location

- `/vercel/share/.env.project` - All environment variables
- Do NOT read/print the full contents; use specific vars as needed

### Useful Commands

```bash
# Type check
pnpm exec tsc --noEmit

# Build
pnpm run build

# Check specific table schema
# Use supabase_execute_sql tool with project_id: rshhnisvmjcclwrzqzwg
```

---

## Deployment

- **Platform:** Vercel
- **Git Repo:** https://github.com/raunaqbn/html-docs
- **Branch:** `main` (production), feature branches for PRs
- **Current working branch:** `v0/raunaqbn-e9667fd8`

### Creating PRs

```bash
gh pr create --base main --title "your title" --body "description"
```

---

## File Structure

```
app/
  api/
    fetch-url/route.ts        # Fetch external URLs
    liveblocks-auth/route.ts  # Liveblocks authentication
  auth/
    callback/route.ts         # OAuth callback
    login/page.tsx            # Login page
    sign-up/page.tsx          # Sign up page
    sign-out/route.ts         # Sign out handler
  d/[id]/page.tsx             # Shared/public document view
  documents/
    [id]/page.tsx             # Authenticated document editor
    page.tsx                  # Document list dashboard
  page.tsx                    # Landing page (redirects if authed)
  layout.tsx                  # Root layout

components/
  collaboration/
    room.tsx                  # Liveblocks room provider
    cursors.tsx               # Cursor presence indicators
    presence.tsx              # User presence display
  comments/
    comment-panel.tsx         # Comment sidebar
  suggestions/
    suggestion-panel.tsx      # Suggestions UI
  document-viewer.tsx         # Main document editor
  shadow-dom-viewer.tsx       # Shadow DOM renderer
  import-dialog.tsx           # HTML import modal
  documents-list.tsx          # Document list component
  user-menu.tsx               # User dropdown
  ui/                         # shadcn/ui components

lib/
  actions/
    comments.ts               # Comment server actions
    documents.ts              # Document server actions
  supabase/
    client.ts                 # Browser Supabase client
    server.ts                 # Server Supabase client
    middleware.ts             # Auth middleware
  html-parser.ts              # HTML → regions parser
  auth-context.tsx            # Auth state provider
  types.ts                    # TypeScript types

liveblocks.config.ts          # Liveblocks types & setup
```

---

## Tips for Debugging

1. **Always check actual DB schema** before assuming column names:
   ```sql
   SELECT column_name, data_type FROM information_schema.columns 
   WHERE table_name = 'your_table' ORDER BY ordinal_position;
   ```

2. **Use console.log("[v0] ...")** for debugging - remove when done

3. **Check `/user_read_only_context/v0_debug_logs.log`** for runtime logs

4. **Supabase queries** - Use the `supabase_execute_sql` tool with `project_id: rshhnisvmjcclwrzqzwg`

5. **Region pagination** - Documents can have 1000+ regions; always use `fetchAllRegions()` helper

---

## Immediate Next Steps

1. **Fix Comments:** The comment creation is still broken. Debug the full flow:
   - UI triggers `createComment` → server action → Supabase insert
   - Check if `users` table has `display_name` or `name` column
   - Verify no RLS blocking inserts
   - Test with direct SQL insert to isolate the issue

2. **Create PR:** Changes on branch `v0/raunaqbn-e9667fd8` need to be merged to `main`

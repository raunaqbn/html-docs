-- Folders — Google-Drive-style organization for documents.
--
-- A folder groups documents and (recursively) other folders. Folders are
-- nestable via `parent_folder_id` (null = a root/top-level folder). A
-- document lives in at most one folder via `documents.folder_id`.
--
-- Sharing mirrors the document model exactly: a folder has its own
-- `visibility` (private|unlisted|public), `share_token`/`share_code` for
-- link access, `share_can_edit`, and a `folder_collaborators` table. The
-- KEY behavior — cascade — is enforced in application code
-- (lib/access/folder-access.ts): access to a folder grants access to
-- every document and subfolder inside it. RLS is disabled app-wide, so
-- the cascade check lives in the server, not the database.
--
-- Idempotent: safe to re-run.

create table if not exists folders (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid,
  -- Parent folder for nesting; null = a root folder. Deleting a parent
  -- cascades to its subfolders (their documents are handled by the
  -- SET NULL below — they fall back to the root, never deleted).
  parent_folder_id  uuid references folders (id) on delete cascade,
  title             text not null default 'Untitled folder',
  visibility        text not null default 'private',
  share_token       text,
  share_code        text,
  share_can_edit    boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists folders_owner_idx
  on folders (owner_id, updated_at desc);
create index if not exists folders_parent_idx
  on folders (parent_folder_id, title);

-- Unique only across non-null codes (most folders never get one).
create unique index if not exists folders_share_code_key
  on folders (share_code)
  where share_code is not null;

alter table folders disable row level security;

-- A document belongs to at most one folder. ON DELETE SET NULL means a
-- deleted folder does NOT delete its documents — they return to the root
-- ("My Documents"). No document data is ever lost to a folder delete.
alter table documents
  add column if not exists folder_id uuid references folders (id) on delete set null;

create index if not exists documents_folder_idx
  on documents (folder_id);

comment on table folders is
  'Nestable folders for organizing documents. Sharing cascades to contents (enforced in lib/access/folder-access.ts). Not RLS-protected.';
comment on column documents.folder_id is
  'The folder this document lives in; null = root. ON DELETE SET NULL so deleting a folder returns its docs to the root.';

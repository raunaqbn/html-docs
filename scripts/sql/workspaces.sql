-- Workspaces — an org-scoped collection of documents accessible to all its
-- members. A new access "context" alongside the single-owner model: a document
-- joins a workspace via documents.workspace_id and becomes readable by every
-- member. Membership + roles are resolved in lib/access/workspace-access.ts
-- (RLS is disabled app-wide, so access is enforced there, not by the DB).
--
-- Idempotent: safe to re-run.

create table if not exists workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists workspaces_owner_idx on workspaces (owner_id);

alter table workspaces disable row level security;

comment on table workspaces is
  'Org-scoped shared document collections. Membership resolved in lib/access/workspace-access.ts; docs join via documents.workspace_id.';

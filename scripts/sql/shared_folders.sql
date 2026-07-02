-- "Shared with me" — folders. Mirror of shared_documents: when a signed-in
-- user opens a folder shared with them (via link/code or as a collaborator),
-- we record one row so the folder turns up in the "Shared with me" section
-- of their dashboard.
--
-- Like shared_documents, this is a convenience index, NOT an access grant —
-- the folder's share link/code or a folder_collaborators row is what
-- authorizes access. If sharing is revoked, the folder is filtered back out.
--
-- One row per (user, folder); re-opening bumps last_opened_at.
--
-- Idempotent: safe to re-run.

create table if not exists shared_folders (
  user_id         uuid not null references auth.users (id) on delete cascade,
  folder_id       uuid not null references folders (id) on delete cascade,
  access_method   text not null default 'link',
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  primary key (user_id, folder_id)
);

create index if not exists shared_folders_user_idx
  on shared_folders (user_id, last_opened_at desc);

alter table shared_folders disable row level security;

comment on table shared_folders is
  'Per-user list of folders the user has opened via someone else''s share. Powers the "Shared with me" section. Not an access grant.';

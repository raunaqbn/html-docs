-- Folder collaborators — people invited to a folder by email, mirroring
-- document_collaborators. A collaborator on a folder gets that role on the
-- folder AND (by cascade, enforced in lib/access/folder-access.ts) on every
-- document and subfolder inside it.
--
-- Roles: viewer (read), commenter (read + comment), editor (read + write),
-- admin (full). `user_id` is null for pre-signup email invites and is
-- matched by email until the invitee signs in.
--
-- Idempotent: safe to re-run.

create table if not exists folder_collaborators (
  id          uuid primary key default gen_random_uuid(),
  folder_id   uuid not null references folders (id) on delete cascade,
  email       text not null,
  user_id     uuid,
  role        text not null default 'viewer'
                check (role in ('viewer', 'commenter', 'editor', 'admin')),
  invited_by  uuid,
  created_at  timestamptz not null default now(),
  unique (folder_id, email)
);

create index if not exists folder_collaborators_folder_idx
  on folder_collaborators (folder_id);
create index if not exists folder_collaborators_user_idx
  on folder_collaborators (user_id);
create index if not exists folder_collaborators_email_idx
  on folder_collaborators (email);

alter table folder_collaborators disable row level security;

comment on table folder_collaborators is
  'People invited to a folder by email. The role cascades to the folder''s documents and subfolders (enforced in lib/access/folder-access.ts).';

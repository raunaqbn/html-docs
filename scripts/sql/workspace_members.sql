-- Workspace members — people in a workspace, invited by email (user_id filled
-- in on signup), mirroring folder_collaborators. Roles: member (read every
-- workspace doc), admin (manage members/docs), owner (full). Users on a
-- verified workspace domain are members implicitly (see workspace_domains) and
-- need no row here.
--
-- Idempotent: safe to re-run.

create table if not exists workspace_members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces (id) on delete cascade,
  email         text not null,
  user_id       uuid,
  role          text not null default 'member'
                  check (role in ('member', 'admin', 'owner')),
  invited_by    uuid,
  created_at    timestamptz not null default now(),
  unique (workspace_id, email)
);

create index if not exists workspace_members_ws_idx on workspace_members (workspace_id);
create index if not exists workspace_members_user_idx on workspace_members (user_id);
create index if not exists workspace_members_email_idx on workspace_members (email);

alter table workspace_members disable row level security;

comment on table workspace_members is
  'Explicit workspace membership by email (user_id filled on signup). Verified-domain members are implicit via workspace_domains. Resolved in lib/access/workspace-access.ts.';

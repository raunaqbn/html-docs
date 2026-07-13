-- Workspace domains — verified email domains whose users auto-join a workspace
-- as 'member'. A domain grants membership ONLY once verified_at is set (DNS TXT
-- record or admin-email check, mirroring lib/actions/domains.ts for sites).
-- unique(domain) binds a domain to a single workspace so membership is
-- unambiguous.
--
-- Idempotent: safe to re-run.

create table if not exists workspace_domains (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces (id) on delete cascade,
  domain        text not null unique,
  verify_token  text,
  verified_at   timestamptz,
  created_at    timestamptz not null default now()
);

create index if not exists workspace_domains_ws_idx on workspace_domains (workspace_id);
create index if not exists workspace_domains_domain_idx on workspace_domains (domain);

alter table workspace_domains disable row level security;

comment on table workspace_domains is
  'Verified email domains that auto-grant workspace membership (member role). Only counts once verified_at is set. Resolved in lib/access/workspace-access.ts.';

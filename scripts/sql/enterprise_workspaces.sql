-- Enterprise workspace foundation.
--
-- This is the canonical, idempotent migration for workspace onboarding,
-- governance, SSO connection metadata, audit events, and enterprise leads.
-- It supersedes the earlier workspace_*.sql fragments and is safe to run on
-- databases where none, some, or all of those fragments have been applied.

create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  slug        text not null unique,
  owner_id    uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.workspaces
  add column if not exists subscription_tier text not null default 'business',
  add column if not exists status text not null default 'active',
  add column if not exists external_sharing_policy text not null default 'allowed',
  add column if not exists public_link_policy text not null default 'allowed',
  add column if not exists link_editing_allowed boolean not null default false,
  add column if not exists domain_auto_join_enabled boolean not null default false,
  add column if not exists default_member_role text not null default 'member',
  add column if not exists require_sso boolean not null default false,
  add column if not exists sso_status text not null default 'not_configured',
  add column if not exists sso_domain text,
  add column if not exists sso_provider_id text,
  add column if not exists onboarding_completed_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workspaces_subscription_tier_check'
  ) then
    alter table public.workspaces add constraint workspaces_subscription_tier_check
      check (subscription_tier in ('business', 'enterprise'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'workspaces_status_check'
  ) then
    alter table public.workspaces add constraint workspaces_status_check
      check (status in ('trial', 'active', 'suspended'));
  end if;
  alter table public.workspaces
    drop constraint if exists workspaces_external_sharing_policy_check;
  alter table public.workspaces
    add constraint workspaces_external_sharing_policy_check
    check (
      external_sharing_policy in (
        'blocked',
        'verified_domains',
        'admins_only',
        'allowed'
      )
    );
  alter table public.workspaces
    drop constraint if exists workspaces_public_link_policy_check;
  alter table public.workspaces
    add constraint workspaces_public_link_policy_check
    check (public_link_policy in ('blocked', 'admins_only', 'allowed'));
  if not exists (
    select 1 from pg_constraint where conname = 'workspaces_default_member_role_check'
  ) then
    alter table public.workspaces add constraint workspaces_default_member_role_check
      check (default_member_role in ('member', 'admin'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'workspaces_sso_status_check'
  ) then
    alter table public.workspaces add constraint workspaces_sso_status_check
      check (sso_status in ('not_configured', 'configuring', 'configured', 'active', 'error'));
  end if;
end $$;

create index if not exists workspaces_owner_idx on public.workspaces (owner_id);

create table if not exists public.workspace_members (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  email         text not null,
  user_id       uuid,
  role          text not null default 'member',
  invited_by    uuid,
  created_at    timestamptz not null default now(),
  unique (workspace_id, email)
);

alter table public.workspace_members
  add column if not exists status text not null default 'invited',
  add column if not exists joined_at timestamptz,
  add column if not exists suspended_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'workspace_members_role_check'
  ) then
    alter table public.workspace_members add constraint workspace_members_role_check
      check (role in ('member', 'admin', 'owner'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'workspace_members_status_check'
  ) then
    alter table public.workspace_members add constraint workspace_members_status_check
      check (status in ('invited', 'active', 'suspended'));
  end if;
end $$;

update public.workspace_members
set status = 'active', joined_at = coalesce(joined_at, created_at)
where user_id is not null and status = 'invited';

create index if not exists workspace_members_ws_idx on public.workspace_members (workspace_id);
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);
create index if not exists workspace_members_email_idx on public.workspace_members (lower(email));

create table if not exists public.workspace_domains (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  domain        text not null unique,
  verify_token  text,
  verified_at   timestamptz,
  created_at    timestamptz not null default now()
);

alter table public.workspace_domains
  add column if not exists auto_join boolean not null default false;

create index if not exists workspace_domains_ws_idx on public.workspace_domains (workspace_id);
create index if not exists workspace_domains_domain_idx on public.workspace_domains (lower(domain));

alter table public.documents
  add column if not exists workspace_id uuid references public.workspaces (id) on delete set null;

create index if not exists documents_workspace_idx on public.documents (workspace_id);

create table if not exists public.workspace_audit_events (
  id             uuid primary key default gen_random_uuid(),
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  actor_user_id  uuid,
  event_type     text not null,
  target_type    text,
  target_id      text,
  target_label   text,
  metadata       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists workspace_audit_events_ws_created_idx
  on public.workspace_audit_events (workspace_id, created_at desc);

create table if not exists public.enterprise_leads (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  work_email       text not null,
  company          text not null,
  role_title       text,
  employee_count   text,
  identity_provider text,
  primary_use_case text,
  timeline         text,
  notes            text,
  source           text not null default 'enterprise_pricing',
  status           text not null default 'new',
  owner_user_id    uuid,
  workspace_id     uuid references public.workspaces (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'enterprise_leads_status_check'
  ) then
    alter table public.enterprise_leads add constraint enterprise_leads_status_check
      check (status in ('new', 'contacted', 'discovery', 'pilot', 'won', 'closed'));
  end if;
end $$;

create index if not exists enterprise_leads_status_created_idx
  on public.enterprise_leads (status, created_at desc);
create index if not exists enterprise_leads_email_idx
  on public.enterprise_leads (lower(work_email));

-- These tenant/control-plane tables are only accessed through authenticated
-- server actions using the service role. Enabling RLS blocks direct browser
-- access even though the legacy document tables still require a separate RLS
-- migration.
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_domains enable row level security;
alter table public.workspace_audit_events enable row level security;
alter table public.enterprise_leads enable row level security;

comment on table public.workspace_audit_events is
  'Append-only security and administration events for an enterprise workspace.';
comment on table public.enterprise_leads is
  'Enterprise contact and onboarding requests shown in the internal admin dashboard.';

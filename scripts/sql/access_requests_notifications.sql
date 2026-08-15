-- Access requests — a user asks the doc owner for access.
-- Run once against your Supabase project via the SQL Editor.

create table if not exists public.access_requests (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references public.documents(id) on delete cascade,
  requester_id  uuid not null,
  requester_email text not null,
  requester_name  text,
  status        text not null default 'pending'
                  check (status in ('pending', 'approved', 'denied')),
  message       text,
  resolved_by   uuid,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);

create unique index if not exists access_requests_unique_pending
  on public.access_requests (document_id, requester_id)
  where status = 'pending';

create index if not exists access_requests_doc_idx
  on public.access_requests (document_id, status);

-- Server-only until an explicit requester/owner policy is added.
alter table public.access_requests enable row level security;

-- Notifications — in-app notifications for access requests, shares, etc.

create table if not exists public.notifications (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  type          text not null,
  title         text not null,
  body          text,
  href          text,
  read          boolean not null default false,
  metadata      jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists notifications_user_idx
  on public.notifications (user_id, read, created_at desc);

alter table public.notifications enable row level security;

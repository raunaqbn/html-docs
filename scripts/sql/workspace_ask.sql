-- Persistent, permission-scoped history and feedback for Ask HTML Docs.
-- Answers store only the bounded source metadata shown to the user; the
-- document_chunks table remains the canonical retrieval store.

create table if not exists workspace_ask_queries (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  user_id       uuid references auth.users(id) on delete set null,
  question      text not null,
  answer        text not null,
  sources       jsonb not null default '[]'::jsonb,
  answer_mode   text not null default 'generated'
                  check (answer_mode in ('generated', 'extractive')),
  feedback      text check (feedback in ('helpful', 'not_helpful')),
  created_at    timestamptz not null default now(),
  feedback_at   timestamptz
);

-- Personal-library questions use the same bounded history table with a null
-- workspace scope. Existing deployments created this column as NOT NULL.
alter table workspace_ask_queries
  alter column workspace_id drop not null;

create index if not exists workspace_ask_queries_workspace_time_idx
  on workspace_ask_queries (workspace_id, created_at desc);
create index if not exists workspace_ask_queries_user_time_idx
  on workspace_ask_queries (user_id, created_at desc);
create index if not exists workspace_ask_queries_user_scope_time_idx
  on workspace_ask_queries (user_id, workspace_id, created_at desc);

-- History is read through membership-checked server actions using the service
-- role. With no browser policies, private answers cannot be queried directly.
alter table workspace_ask_queries enable row level security;

comment on table workspace_ask_queries is
  'Saved Ask HTML Docs answers, citations, and member feedback. All reads/writes pass through application membership checks.';

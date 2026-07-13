-- Durable reindex queue for the Workspace semantic indexer. A document change
-- enqueues a row here (event-driven enqueue via document_events is a follow-up);
-- the cron worker (app/api/cron/workspace-index) drains pending rows AND
-- reconciles workspace docs that have no chunks yet, so indexing works even
-- before the enqueue wiring lands.
--
-- Idempotent: safe to re-run.

create table if not exists workspace_index_jobs (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references documents (id) on delete cascade,
  workspace_id  uuid references workspaces (id) on delete cascade,
  state         text not null default 'pending'
                  check (state in ('pending', 'done', 'error')),
  attempts      int not null default 0,
  run_after     timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

create index if not exists workspace_index_jobs_state_idx
  on workspace_index_jobs (state, run_after);
create index if not exists workspace_index_jobs_doc_idx
  on workspace_index_jobs (document_id);

alter table workspace_index_jobs disable row level security;

comment on table workspace_index_jobs is
  'Reindex queue for the workspace semantic indexer (drained by app/api/cron/workspace-index).';

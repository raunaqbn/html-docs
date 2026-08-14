-- Persist each accepted Docsmith create-document tool call independently.
-- This prevents a linked chat from marking later, unaccepted revisions as done.
-- Idempotent: safe to re-run.

create table if not exists chat_session_creations (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references chat_sessions(id) on delete cascade,
  tool_call_id  text not null,
  document_id   uuid not null references documents(id) on delete cascade,
  created_at    timestamptz not null default now(),
  unique (session_id, tool_call_id)
);

create index if not exists chat_session_creations_session_idx
  on chat_session_creations (session_id, created_at);

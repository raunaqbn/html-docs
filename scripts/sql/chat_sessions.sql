-- Chat sessions for the /chat creation flow.
-- Each conversation gets a session; when the user accepts a generated
-- doc, document_id is set to link the session to the real document.
--
-- Idempotent: safe to re-run.

create table if not exists chat_sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid,
  title       text not null default 'New chat',
  document_id uuid references documents(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists chat_sessions_user_idx
  on chat_sessions (user_id, updated_at desc);

-- Messages for chat sessions. Separate from ai_chat_messages which
-- has a hard FK to documents. These messages belong to sessions that
-- may or may not become documents.

create table if not exists chat_session_messages (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references chat_sessions(id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null default '',
  parts       jsonb,
  user_id     uuid,
  created_at  timestamptz not null default now()
);

create index if not exists chat_session_messages_session_idx
  on chat_session_messages (session_id, created_at);

-- Persistent personal Ask HTML Docs conversations.
-- Retrieval still reads from document_chunks; these tables store only chat
-- text and the bounded citation metadata returned with an answer.

create table if not exists knowledge_chat_threads (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  title            text not null,
  legacy_query_id  uuid unique references workspace_ask_queries(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists knowledge_chat_messages (
  id               uuid primary key default gen_random_uuid(),
  thread_id        uuid not null references knowledge_chat_threads(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  sources          jsonb not null default '[]'::jsonb,
  answer_mode      text check (answer_mode in ('generated', 'extractive')),
  feedback         text check (feedback in ('helpful', 'not_helpful')),
  feedback_at      timestamptz,
  legacy_query_id  uuid references workspace_ask_queries(id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (legacy_query_id, role)
);

create index if not exists knowledge_chat_threads_user_time_idx
  on knowledge_chat_threads (user_id, updated_at desc);
create index if not exists knowledge_chat_messages_thread_time_idx
  on knowledge_chat_messages (thread_id, created_at asc);

-- Private chat data is only accessed by authenticated server code after an
-- explicit ownership check. No browser-facing policies are created.
alter table knowledge_chat_threads enable row level security;
alter table knowledge_chat_messages enable row level security;

comment on table knowledge_chat_threads is
  'Personal Ask HTML Docs conversation threads owned by one user.';
comment on table knowledge_chat_messages is
  'Messages and bounded citations for personal Ask HTML Docs conversations.';

-- Preserve the original one-question history by turning each saved answer
-- into its own conversation. The legacy IDs make this migration idempotent.
insert into knowledge_chat_threads (
  user_id,
  title,
  legacy_query_id,
  created_at,
  updated_at
)
select
  user_id,
  left(regexp_replace(trim(question), '\s+', ' ', 'g'), 80),
  id,
  created_at,
  created_at
from workspace_ask_queries
where workspace_id is null
  and user_id is not null
on conflict (legacy_query_id) do nothing;

insert into knowledge_chat_messages (
  thread_id,
  role,
  content,
  legacy_query_id,
  created_at
)
select
  thread.id,
  'user',
  query.question,
  query.id,
  query.created_at
from workspace_ask_queries query
join knowledge_chat_threads thread on thread.legacy_query_id = query.id
where query.workspace_id is null
on conflict (legacy_query_id, role) do nothing;

insert into knowledge_chat_messages (
  thread_id,
  role,
  content,
  sources,
  answer_mode,
  feedback,
  feedback_at,
  legacy_query_id,
  created_at
)
select
  thread.id,
  'assistant',
  query.answer,
  query.sources,
  query.answer_mode,
  query.feedback,
  query.feedback_at,
  query.id,
  query.created_at + interval '1 millisecond'
from workspace_ask_queries query
join knowledge_chat_threads thread on thread.legacy_query_id = query.id
where query.workspace_id is null
on conflict (legacy_query_id, role) do nothing;

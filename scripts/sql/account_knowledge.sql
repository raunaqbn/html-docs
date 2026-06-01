-- Global writing rules that apply across ALL documents for a user.
-- Fetched by the /api/chat route and injected into the system prompt
-- alongside per-document knowledge.
--
-- One row per user. Upsert on user_id.
--
-- Idempotent: safe to re-run.

create table if not exists account_knowledge (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enforce one row per user
create unique index if not exists account_knowledge_user_id_idx
  on account_knowledge(user_id);

comment on table account_knowledge is
  'Global writing rules for Docsmith. One row per user, content is injected into every chat system prompt regardless of which document the user is chatting about.';

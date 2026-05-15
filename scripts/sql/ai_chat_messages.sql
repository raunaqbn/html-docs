-- Persistent chat history for the in-document AI panel ("Docsmith").
-- One conversation per document; rows ordered by created_at to
-- replay the thread on mount.
--
-- Schema notes:
--   • role — 'user' or 'assistant'. CHECK constraint enforces.
--   • content — flat text (the model's prose / the user's question).
--     Always populated; even tool calls have a text counterpart.
--   • parts — full UIMessage parts blob from the AI SDK. Contains
--     tool calls (proposeEdits) with their inputs/outputs so the
--     accept/reject cards can be re-rendered after a reload. JSONB
--     so we can index later if needed.
--   • user_id — set when the caller was signed in; null for
--     anonymous-doc chats. Not used for gating today; logged for
--     future per-user analytics / quota.
--
-- RLS stays disabled on this table (consistent with all others —
-- see CLAUDE.md). The /api/chat route uses the service-role admin
-- client so RLS isn't consulted anyway.
--
-- Idempotent: safe to re-run.

create table if not exists ai_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null default '',
  parts       jsonb,
  user_id     uuid,
  created_at  timestamptz not null default now()
);

create index if not exists ai_chat_messages_doc_idx
  on ai_chat_messages (document_id, created_at);

comment on table ai_chat_messages is
  'Per-document chat history for the AI panel ("Docsmith"). One conversation per doc.';
comment on column ai_chat_messages.parts is
  'Full UIMessage parts blob from the Vercel AI SDK. Required for proposeEdits tool calls so the accept/reject cards survive page reload.';

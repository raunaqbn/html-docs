-- Persists whether a Docsmith "Suggested edit" card — a `proposeEdits`
-- or `insertBlocks` tool call in the chat panel — has been accepted or
-- rejected by the user.
--
-- Without this, the accept/reject decision lived only in React state.
-- The edit WAS applied to the document, but on page reload the card
-- had no memory of it: it rehydrated from ai_chat_messages.parts and
-- rendered "pending" again with Accept/Reject buttons, making it look
-- like the edit had never been inserted.
--
-- Keyed by the Vercel AI SDK's tool_call_id, which is stable across
-- reloads: it's stored inside ai_chat_messages.parts and re-read
-- verbatim when the panel rehydrates its history.
--
-- Idempotent: safe to re-run.

create table if not exists ai_chat_edit_resolutions (
  document_id  uuid not null references documents (id) on delete cascade,
  -- AI SDK tool-call id of the proposeEdits / insertBlocks card.
  tool_call_id text not null,
  status       text not null check (status in ('accepted', 'rejected')),
  resolved_by  uuid,
  resolved_at  timestamptz not null default now(),
  primary key (document_id, tool_call_id)
);

create index if not exists ai_chat_edit_resolutions_doc_idx
  on ai_chat_edit_resolutions (document_id);

comment on table ai_chat_edit_resolutions is
  'Accepted/rejected state of Docsmith suggested-edit cards, keyed by AI SDK tool_call_id. Lets the accept/reject decision survive a page reload so an applied edit stops showing as pending.';

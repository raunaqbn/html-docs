-- Per-document persistent instructions for Docsmith.
-- "Knowledge" is injected into every chat system prompt for the doc,
-- e.g. "always write in AP style", "this is a technical spec for engineers".
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists knowledge text;

comment on column documents.knowledge is
  'Persistent instructions for the Docsmith AI chat panel. Injected into every system prompt when chatting about this document. Examples: "always write in AP style", "this is a technical spec for engineers", "use formal tone".';

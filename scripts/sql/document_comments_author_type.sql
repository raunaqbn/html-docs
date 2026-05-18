-- Marks whether a comment was written by a human or an AI agent.
--
-- Why: agents can now comment on docs over the v1 API, and the comment
-- panel needs to render agent comments distinctly (badge, avatar) so a
-- human collaborator can tell at a glance who said what. Until now the
-- UI inferred its one AI author ("Docsmith") from a fragile name-only
-- heuristic (user_id IS NULL AND user_name = 'Docsmith'). That doesn't
-- generalize to arbitrary agent names like "Claude Code".
--
--   author_type = 'human'  → a person (the default; all existing rows).
--   author_type = 'agent'  → an AI agent; agent_name holds its name.
--
-- agent_name is denormalized onto the row (rather than joined from
-- agent_api_keys) so attribution stays stable even after the key that
-- created the comment is revoked or renamed.
--
-- Idempotent: safe to re-run.

alter table document_comments
  add column if not exists author_type text not null default 'human';

alter table document_comments
  add column if not exists agent_name text;

comment on column document_comments.author_type is
  'Who authored the comment: ''human'' or ''agent''. Drives distinct rendering in the comment panel.';
comment on column document_comments.agent_name is
  'Display name of the authoring agent (e.g. "Claude Code"). Set when author_type = ''agent''.';

-- Marks whether a version snapshot was captured by a human or an agent.
--
-- Why: agents can now edit docs over the v1 API, and every API write
-- captures a version snapshot. document_versions.created_by is null for
-- those (no user session), so the version panel would label them the
-- generic "Anonymous". With author_type/agent_name the panel can show
-- "Claude Code" instead — consistent with comment attribution
-- (see document_comments_author_type.sql).
--
--   author_type = 'human'  → captured by a signed-in user (the default).
--   author_type = 'agent'  → captured by an API agent; agent_name set.
--
-- Idempotent: safe to re-run.

alter table document_versions
  add column if not exists author_type text not null default 'human';

alter table document_versions
  add column if not exists agent_name text;

comment on column document_versions.author_type is
  'Who captured the version: ''human'' or ''agent''.';
comment on column document_versions.agent_name is
  'Display name of the authoring agent. Set when author_type = ''agent''.';

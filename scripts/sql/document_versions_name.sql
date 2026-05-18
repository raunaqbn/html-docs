-- Optional human-given name for a document version (Google-Docs-style
-- "Name current version").
--
--   name IS NULL  → an auto-captured version; the UI shows a timestamp
--                   label ("Version 12 · 2 hours ago").
--   name NOT NULL → a version the user named ("Draft sent to client").
--
-- The NULL / NOT-NULL split is itself the auto-vs-named discriminator,
-- so there is no separate boolean flag to keep consistent.
--
-- Idempotent: safe to re-run.

alter table public.document_versions
  add column if not exists name text;

comment on column public.document_versions.name is
  'User-given version name. NULL = auto-captured version (UI shows a timestamp label).';

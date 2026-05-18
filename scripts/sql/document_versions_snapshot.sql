-- Add the JSONB snapshot column the version-history feature requires.
--
-- Why: a document version is stored as a full snapshot —
--   { title, html_content, regions: [ { region_key, content }, … ] }
-- — written to `document_versions.snapshot`. The table was scaffolded
-- outside scripts/sql/ with only a plain `html_content text` column and
-- never got `snapshot`, so every version write (manual save, auto-save,
-- API POST /versions, pre-edit checkpoints, restore) failed with
-- "column snapshot of relation document_versions does not exist".
--
-- The legacy `html_content` column is left in place (nullable, unused) —
-- this migration is purely additive and non-destructive. There are no
-- existing version rows to backfill.
--
-- Idempotent: safe to re-run.

alter table public.document_versions
  add column if not exists snapshot jsonb;

comment on column public.document_versions.snapshot is
  'Full version snapshot: { title, html_content, regions[] }. Source of truth for restore.';

-- Repo → site sync metadata (Phase 2 of the wiki/docs-sites plan).
--
-- Docs created/updated by `POST /api/v1/sites/:id/sync` are keyed to the
-- source file in the repo so CI runs are idempotent:
--   sync_source_path — repo-relative path of the markdown file
--   sync_hash        — content hash from the manifest; matching hash → skip
--
-- Run after sites.sql.

alter table documents add column if not exists sync_source_path text;
alter table documents add column if not exists sync_hash text;

create index if not exists documents_sync_source_idx
  on documents (site_id, sync_source_path)
  where sync_source_path is not null;

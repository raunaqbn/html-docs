-- Add a `source` column to documents to track how each document was created.
-- Values: blank, paste, upload, url, google-doc, google-slides, pdf, ai-generate, api.
-- Null for documents created before this migration.
-- Idempotent: safe to re-run.

alter table documents add column if not exists source text;

comment on column documents.source is
  'How the document was created: blank, paste, upload, url, google-doc, google-slides, pdf, ai-generate, api. Null for docs created before this column.';

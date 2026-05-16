-- Appendix files attached to a document.
--
-- Two ways a row lands in this table:
--   1. source = 'generation' — written when generateDocumentWithAi()
--      creates a doc; one row per file the user uploaded as context to
--      the AI. Preserves the AI's source material so editors can see
--      what the draft was built from.
--   2. source = 'upload' — added by the user from the Appendix side
--      panel after the doc exists. Useful for keeping reference
--      material (data files, briefs, transcripts) alongside the doc.
--
-- Storage: file content is kept inline in a text column. Matches the
-- generate-AI flow which already caps uploads at 1MB of text-only
-- files (see components/generate-ai-dialog.tsx MAX_APPENDIX_FILE_BYTES).
-- Going through a separate storage bucket would add complexity and a
-- second round-trip without any size win at this scale.
--
-- RLS stays disabled (consistent with the rest of the schema — see
-- CLAUDE.md). Server actions do the ownership checks via the admin
-- client, mirroring how versions/images already work.
--
-- Idempotent: safe to re-run.

create table if not exists document_appendix_files (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents(id) on delete cascade,
  name        text not null,
  mime_type   text,
  content     text not null,
  size_bytes  integer not null default 0,
  source      text not null default 'upload' check (source in ('generation', 'upload')),
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create index if not exists document_appendix_files_doc_idx
  on document_appendix_files (document_id, created_at);

comment on table document_appendix_files is
  'Files attached to a document — either supplied as context to the AI generator (source=generation) or uploaded later from the Appendix panel (source=upload).';
comment on column document_appendix_files.content is
  'Full text content of the file. Capped at ~1MB at the application layer to match the generate-AI upload limit.';
comment on column document_appendix_files.source is
  'How the file got here. ''generation'' = passed to generateDocumentWithAi; ''upload'' = added manually from the Appendix panel.';

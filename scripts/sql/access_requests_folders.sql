-- Extend access requests + notifications to cover folders.
--
-- The existing access_requests / notifications flow is document-scoped
-- (document_id NOT NULL). To let a user request access to a FOLDER (and to
-- notify the folder owner), we add a nullable folder_id to both tables.
-- Exactly one of (document_id, folder_id) is set on any given row.
--
-- document_id is relaxed to nullable so a folder request needn't carry one.
--
-- Idempotent: safe to re-run.

-- access_requests: add folder_id, relax document_id to nullable.
alter table public.access_requests
  add column if not exists folder_id uuid references public.folders (id) on delete cascade;

alter table public.access_requests
  alter column document_id drop not null;

-- One pending request per (folder, requester), matching the doc-side index.
create unique index if not exists access_requests_unique_pending_folder
  on public.access_requests (folder_id, requester_id)
  where status = 'pending' and folder_id is not null;

create index if not exists access_requests_folder_idx
  on public.access_requests (folder_id, status);

-- notifications already carry `href` + `metadata` (jsonb), so a folder
-- notification just stores the folder id in metadata and points href at
-- /documents?folder=<id>. No column change needed there, but we add a
-- convenience index-free comment for clarity.
comment on column public.access_requests.folder_id is
  'Set for folder access requests; null for document requests. Exactly one of (document_id, folder_id) is set.';

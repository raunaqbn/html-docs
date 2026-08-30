-- First-class native file support for the drive-style document library.
--
-- HTML and Markdown continue to use their existing editable projections.
-- PDF, audio, and video keep their original private file in Storage and use
-- document comments as the shared human/agent collaboration layer.

-- Include the older native-PDF foundation here as well. Some deployments
-- predate scripts/sql/document_pdf_type.sql; this migration is intentionally
-- self-contained so adding audio/video cannot fail halfway through.
alter table public.documents
  add column if not exists type text not null default 'html';

alter table public.documents
  add column if not exists pdf_storage_path text;

alter table public.documents
  add column if not exists file_storage_bucket text;

alter table public.documents
  add column if not exists file_storage_path text;

alter table public.documents
  add column if not exists file_mime_type text;

alter table public.documents
  add column if not exists file_size_bytes bigint;

alter table public.documents
  add column if not exists original_file_name text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'documents_native_file_type_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_native_file_type_check
      check (type in ('html', 'pdf', 'audio', 'video'));
  end if;
end
$$;

do $$
begin
  -- Supabase-hosted Postgres exposes storage.buckets directly. Split
  -- deployments may point POSTGRES_URL at a schema database while Storage is
  -- managed through the Supabase API; in that case bucket provisioning is a
  -- separate service call and this migration should still complete.
  if to_regclass('storage.buckets') is not null then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values (
        'document-files',
        'document-files',
        false,
        52428800,
        array[
          'application/pdf', 'application/octet-stream',
          'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a',
          'audio/wav', 'audio/x-wav', 'audio/vnd.wave', 'audio/aac', 'audio/ogg',
          'video/mp4', 'video/x-m4v', 'video/quicktime', 'video/webm'
        ]::text[]
      )
      on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types
    $sql$;
  end if;
end
$$;

create index if not exists documents_native_files_idx
  on public.documents (type, updated_at desc)
  where type in ('pdf', 'audio', 'video');

comment on column public.documents.file_storage_bucket is
  'Private Supabase Storage bucket containing a native PDF/audio/video file.';
comment on column public.documents.file_storage_path is
  'Private object path for the original native document file.';
comment on column public.documents.file_mime_type is
  'Validated MIME type supplied for the original native document file.';
comment on column public.documents.file_size_bytes is
  'Original native file size in bytes.';
comment on column public.documents.original_file_name is
  'Original uploaded filename, retained for download and display.';

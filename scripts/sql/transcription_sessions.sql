-- Transcription sessions — one per recording in a document.
-- Run this once against your Supabase project via the SQL Editor.

create table if not exists public.transcription_sessions (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references public.documents(id) on delete cascade,
  status        text not null default 'recording'
                  check (status in ('recording', 'paused', 'stopped', 'cleaned')),
  started_at    timestamptz not null default now(),
  stopped_at    timestamptz,
  user_id       uuid,
  created_at    timestamptz not null default now()
);

create index if not exists transcription_sessions_doc_idx
  on public.transcription_sessions (document_id, created_at desc);

-- Disabled to match the rest of the project's tables.
alter table public.transcription_sessions disable row level security;

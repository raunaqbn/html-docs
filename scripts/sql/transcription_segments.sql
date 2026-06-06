-- Transcription segments — one per Whisper-returned chunk of text.
-- Run this once against your Supabase project via the SQL Editor.

create table if not exists public.transcription_segments (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.transcription_sessions(id) on delete cascade,
  document_id     uuid not null references public.documents(id) on delete cascade,
  segment_index   int not null,
  raw_text        text not null,
  region_key      text,
  created_at      timestamptz not null default now()
);

create index if not exists transcription_segments_session_idx
  on public.transcription_segments (session_id, segment_index);

-- Disabled to match the rest of the project's tables.
alter table public.transcription_segments disable row level security;

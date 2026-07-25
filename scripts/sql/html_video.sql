-- Deterministic HTML-video compositions and their rendered derivatives.
-- Safe to run repeatedly.

create table if not exists video_compositions (
  id uuid primary key default gen_random_uuid(),
  share_code text not null default substring(replace(gen_random_uuid()::text, '-', '') from 1 for 10),
  document_id uuid references documents(id) on delete cascade,
  owner_id uuid not null references users(id) on delete cascade,
  kind text not null default 'document'
    check (kind in ('standalone', 'document', 'lesson')),
  title text not null,
  prompt text not null,
  status text not null default 'generating'
    check (status in ('generating', 'validating', 'ready', 'failed', 'archived')),
  version integer not null default 1 check (version > 0),
  width integer not null check (width between 240 and 4096),
  height integer not null check (height between 240 and 4096),
  fps integer not null check (fps in (24, 30, 60)),
  duration_ms integer not null check (duration_ms >= 250),
  composition jsonb,
  provider text,
  model text,
  generation_metadata jsonb not null default '{}'::jsonb,
  validation_report jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint video_compositions_kind_document_check check (
    (kind = 'standalone' and document_id is null)
    or
    (kind in ('document', 'lesson') and document_id is not null)
  )
);

create index if not exists video_compositions_document_idx
  on video_compositions(document_id, created_at desc);

create index if not exists video_compositions_owner_idx
  on video_compositions(owner_id, updated_at desc);

create unique index if not exists video_compositions_share_code_key
  on video_compositions(share_code);

create table if not exists video_renders (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  composition_version integer not null check (composition_version > 0),
  status text not null default 'queued'
    check (status in ('queued', 'rendering', 'uploading', 'complete', 'failed', 'cancelled')),
  format text not null default 'mp4' check (format in ('mp4', 'webm', 'gif')),
  quality text not null default 'standard' check (quality in ('draft', 'standard', 'high')),
  variables jsonb not null default '{}'::jsonb,
  output_storage_path text,
  poster_storage_path text,
  output_url text,
  poster_url text,
  duration_ms integer,
  width integer,
  height integer,
  fps integer,
  file_size_bytes bigint,
  error_message text,
  render_log jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists video_renders_composition_idx
  on video_renders(composition_id, created_at desc);

-- Earlier installs capped compositions at three minutes. Keep the lower
-- integrity bound while allowing detailed, long-form local renders.
alter table video_compositions
  drop constraint if exists video_compositions_duration_ms_check;
alter table video_compositions
  add constraint video_compositions_duration_ms_check
  check (duration_ms >= 250);

-- Only server-side actions use these records. Keep the source compositions
-- private even though their rendered MP4 derivatives live in a public bucket.
alter table video_compositions enable row level security;
alter table video_renders enable row level security;

comment on table video_compositions is
  'Model-authored deterministic HTML-video source retained independently of the rendered document block.';
comment on table video_renders is
  'Immutable rendered derivatives tied to an exact video_composition version.';

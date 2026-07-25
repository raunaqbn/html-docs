-- Source-grounded courses, immutable HTML-video projects, and Guided Studio.
-- Additive and safe to run repeatedly. Application routes use the service
-- role after explicit ownership checks; project source stays private.
-- Prerequisite on a fresh database: run scripts/sql/html_video.sql first.

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  folder_id uuid references folders(id) on delete set null,
  site_id uuid references sites(id) on delete set null,
  logical_id text not null,
  title text not null,
  description text not null default '',
  audience text not null default '',
  depth text not null default 'intermediate'
    check (depth in ('introductory', 'intermediate', 'advanced')),
  status text not null default 'preview'
    check (status in ('building', 'preview', 'published', 'failed', 'archived')),
  visibility text not null default 'private'
    check (visibility in ('private', 'unlisted', 'public')),
  share_code text not null default substring(replace(gen_random_uuid()::text, '-', '') from 1 for 10),
  current_version integer not null default 1 check (current_version > 0),
  project jsonb not null,
  design_settings jsonb not null default '{}'::jsonb,
  voice_settings jsonb not null default '{}'::jsonb,
  website_settings jsonb not null default '{}'::jsonb,
  published_version integer,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, logical_id)
);

create unique index if not exists courses_share_code_key on courses(share_code);
create index if not exists courses_owner_idx on courses(owner_id, updated_at desc);

create table if not exists course_source_snapshots (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  version integer not null check (version > 0),
  fingerprint text not null,
  git_commit text,
  source_manifest jsonb not null,
  evidence_manifest jsonb not null default '[]'::jsonb,
  privacy_metadata jsonb not null default '{}'::jsonb,
  storage_path text,
  created_at timestamptz not null default now(),
  unique (course_id, version)
);

create index if not exists course_source_snapshots_course_idx
  on course_source_snapshots(course_id, version desc);

create table if not exists course_project_files (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  version integer not null check (version > 0),
  relative_path text not null,
  storage_path text not null,
  sha256 text not null,
  bytes bigint not null check (bytes >= 0),
  mime_type text not null default 'application/octet-stream',
  created_at timestamptz not null default now(),
  unique (course_id, version, relative_path)
);

create index if not exists course_project_files_course_idx
  on course_project_files(course_id, version, relative_path);

create table if not exists course_lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  logical_id text not null,
  module_id text not null,
  module_position integer not null default 0,
  lesson_position integer not null default 0,
  slug text not null,
  title text not null,
  summary text not null default '',
  objectives jsonb not null default '[]'::jsonb,
  prerequisites jsonb not null default '[]'::jsonb,
  evidence_ids jsonb not null default '[]'::jsonb,
  source_dependencies jsonb not null default '[]'::jsonb,
  document_id uuid references documents(id) on delete set null,
  composition_id uuid references video_compositions(id) on delete set null,
  knowledge_checks jsonb not null default '[]'::jsonb,
  status text not null default 'planned'
    check (status in ('planned', 'authored', 'built', 'stale', 'conflicted')),
  stale_reason jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (course_id, logical_id),
  unique (course_id, slug)
);

create index if not exists course_lessons_course_idx
  on course_lessons(course_id, module_position, lesson_position);

create table if not exists video_project_versions (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  version integer not null check (version > 0),
  parent_version_id uuid references video_project_versions(id) on delete set null,
  project_bundle jsonb not null,
  compiled_composition jsonb not null,
  audio_manifest jsonb,
  caption_manifest jsonb,
  quality_report jsonb,
  source_provenance jsonb not null default '{}'::jsonb,
  generation_hash text,
  created_by text not null default 'local-agent',
  created_at timestamptz not null default now(),
  unique (composition_id, version)
);

create index if not exists video_project_versions_composition_idx
  on video_project_versions(composition_id, version desc);

alter table video_compositions add column if not exists current_project_version_id uuid;
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'video_compositions_current_project_version_fkey'
  ) then
    alter table video_compositions
      add constraint video_compositions_current_project_version_fkey
      foreign key (current_project_version_id) references video_project_versions(id) on delete set null;
  end if;
end $$;

create table if not exists video_edit_requests (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  project_version_id uuid references video_project_versions(id) on delete set null,
  requested_by uuid not null references users(id) on delete cascade,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'complete', 'dismissed')),
  instruction text not null,
  selection_context jsonb not null default '{}'::jsonb,
  result_version_id uuid references video_project_versions(id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists video_edit_requests_composition_idx
  on video_edit_requests(composition_id, status, created_at desc);

create table if not exists video_manual_overrides (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  project_version_id uuid references video_project_versions(id) on delete cascade,
  scene_id text not null,
  element_id text not null,
  properties jsonb not null,
  created_by uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (composition_id, project_version_id, scene_id, element_id)
);

create table if not exists video_studio_drafts (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  owner_id uuid not null references users(id) on delete cascade,
  base_version_id uuid references video_project_versions(id) on delete set null,
  project_patch jsonb not null default '{}'::jsonb,
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (composition_id, owner_id)
);

create index if not exists video_studio_drafts_owner_idx
  on video_studio_drafts(owner_id, updated_at desc);

create table if not exists course_progress (
  course_id uuid not null references courses(id) on delete cascade,
  lesson_id uuid not null references course_lessons(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  completed boolean not null default false,
  progress numeric not null default 0 check (progress between 0 and 1),
  last_position_ms integer not null default 0 check (last_position_ms >= 0),
  updated_at timestamptz not null default now(),
  primary key (course_id, lesson_id, user_id)
);

create table if not exists course_check_attempts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  lesson_id uuid not null references course_lessons(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  anonymous_id text,
  check_id text not null,
  answer jsonb not null,
  correct boolean not null,
  created_at timestamptz not null default now(),
  check (user_id is not null or anonymous_id is not null)
);

create index if not exists course_check_attempts_lesson_idx
  on course_check_attempts(course_id, lesson_id, created_at desc);

alter table courses enable row level security;
alter table course_source_snapshots enable row level security;
alter table course_project_files enable row level security;
alter table course_lessons enable row level security;
alter table video_project_versions enable row level security;
alter table video_edit_requests enable row level security;
alter table video_manual_overrides enable row level security;
alter table video_studio_drafts enable row level security;
alter table course_progress enable row level security;
alter table course_check_attempts enable row level security;

insert into storage.buckets (id, name, public, file_size_limit)
values ('course-projects', 'course-projects', false, 104857600)
on conflict (id) do update set public = false;

comment on table courses is
  'Stable course identities. Automatic runs create private preview versions; publishing is explicit.';
comment on table video_project_versions is
  'Immutable editable source bundles and compiled compositions for one logical video.';
comment on table video_manual_overrides is
  'Structured Studio property edits keyed by stable data-html-video-id and preserved across regeneration.';

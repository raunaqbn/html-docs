-- Standalone HTML videos and mutable Guided Studio drafts.
-- Additive and safe to run after html_video.sql and html_courses.sql.

alter table video_compositions
  alter column document_id drop not null;

alter table video_compositions
  add column if not exists kind text not null default 'document';

alter table video_compositions
  drop constraint if exists video_compositions_kind_check;

alter table video_compositions
  add constraint video_compositions_kind_check
  check (kind in ('standalone', 'document', 'lesson'));

alter table video_compositions
  drop constraint if exists video_compositions_kind_document_check;

alter table video_compositions
  add constraint video_compositions_kind_document_check
  check (
    (kind = 'standalone' and document_id is null)
    or
    (kind in ('document', 'lesson') and document_id is not null)
  );

create index if not exists video_compositions_owner_idx
  on video_compositions(owner_id, updated_at desc);

create table if not exists video_studio_drafts (
  id uuid primary key default gen_random_uuid(),
  composition_id uuid not null references video_compositions(id) on delete cascade,
  owner_id uuid not null references users(id) on delete cascade,
  base_version_id uuid,
  project_patch jsonb not null default '{}'::jsonb,
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (composition_id, owner_id)
);

do $$
begin
  if to_regclass('public.video_project_versions') is not null
    and not exists (
      select 1
      from pg_constraint
      where conname = 'video_studio_drafts_base_version_id_fkey'
        and conrelid = 'public.video_studio_drafts'::regclass
    )
  then
    alter table video_studio_drafts
      add constraint video_studio_drafts_base_version_id_fkey
      foreign key (base_version_id) references video_project_versions(id) on delete set null;
  end if;
end
$$;

create index if not exists video_studio_drafts_owner_idx
  on video_studio_drafts(owner_id, updated_at desc);

alter table video_studio_drafts enable row level security;

comment on column video_compositions.kind is
  'Logical placement: standalone shareable video, document embed, or lesson-linked video.';

comment on table video_studio_drafts is
  'Mutable Studio patch based on an immutable project version; committing creates a new video_project_versions row.';

do $$
begin
  if to_regclass('public.video_manual_overrides') is not null then
    execute $comment$
      comment on table video_manual_overrides is
      'Structured Studio property edits keyed by stable data-html-video-id and preserved across regeneration.'
    $comment$;
  end if;
end
$$;

notify pgrst, 'reload schema';

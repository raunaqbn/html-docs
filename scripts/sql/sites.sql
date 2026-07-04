-- Sites: publish a folder as a multi-page documentation site / wiki.
--
-- A site is a THIN publishing layer over a folder. The folder keeps
-- owning structure + permissions (nesting, folder_collaborators roles,
-- cascade via lib/access/folder-access.ts); the sites row owns only
-- publishing concerns: the public slug, access mode, theme, index page,
-- and (later) a custom domain. Pages are ordinary documents inside the
-- folder tree that carry a per-site page_slug + position.
--
-- Run after folders.sql and documents_publish.sql.

create table if not exists sites (
  id                 uuid primary key default gen_random_uuid(),
  folder_id          uuid not null unique references folders (id) on delete cascade,
  owner_id           uuid not null,
  slug               text not null,
  name               text not null default 'Untitled site',
  -- 'public'  → docs-site mode: CDN-cached, indexed
  -- 'private' → wiki mode: folder-role gated, no-store, noindex
  access             text not null default 'public'
                     check (access in ('public', 'private')),
  index_document_id  uuid references documents (id) on delete set null,
  -- { accent?: string, logo_url?: string, footer_text?: string, chrome?: 'full'|'none' }
  theme              jsonb not null default '{}'::jsonb,
  published_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create unique index if not exists sites_slug_key on sites (slug);
create index if not exists sites_owner_idx on sites (owner_id);

-- Matches the app-wide posture (RLS disabled; access enforced in app code).
alter table sites disable row level security;

-- ── Pages: slug + ordering on documents, scoped to a site ─────────────
--
-- site_id is DENORMALIZED from the folder chain (set when a doc is
-- created in / moved into a site's folder tree, cleared on move-out) so
-- that page-tree fetches, the per-site page_slug uniqueness index, and
-- FTS scoping are single-table queries. Kept in sync by app code in
-- lib/actions/folders.ts + lib/actions/sites.ts; drift is repairable
-- with sites_repair.sql.

alter table documents add column if not exists site_id uuid references sites (id) on delete set null;
alter table documents add column if not exists page_slug text;
alter table documents add column if not exists page_position integer not null default 0;

create unique index if not exists documents_site_page_slug_key
  on documents (site_id, page_slug)
  where site_id is not null and page_slug is not null;
create index if not exists documents_site_idx
  on documents (site_id, page_position)
  where site_id is not null;

-- ── Shared slug namespace ──────────────────────────────────────────────
--
-- sites.slug and documents.published_slug both resolve at /site/<seg1>,
-- so a value may exist in at most one of the two tables. App code checks
-- both in checkSlugAvailable(); these triggers are the belt-and-suspenders
-- guarantee under concurrent publishes.

create or replace function sites_slug_not_in_documents() returns trigger
language plpgsql as $$
begin
  if exists (select 1 from documents where published_slug = new.slug) then
    raise exception 'slug % already used by a published document', new.slug
      using errcode = '23505';
  end if;
  return new;
end $$;

create or replace function documents_slug_not_in_sites() returns trigger
language plpgsql as $$
begin
  if new.published_slug is not null
     and exists (select 1 from sites where slug = new.published_slug) then
    raise exception 'slug % already used by a site', new.published_slug
      using errcode = '23505';
  end if;
  return new;
end $$;

drop trigger if exists sites_slug_cross_check on sites;
create trigger sites_slug_cross_check
  before insert or update of slug on sites
  for each row execute function sites_slug_not_in_documents();

drop trigger if exists documents_slug_cross_check on documents;
create trigger documents_slug_cross_check
  before insert or update of published_slug on documents
  for each row execute function documents_slug_not_in_sites();

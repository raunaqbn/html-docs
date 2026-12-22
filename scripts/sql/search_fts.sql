-- Full-text search over documents (Phase 3 of the wiki/docs-sites plan).
--
-- Region-level indexing: editable_regions is the text store, so the tsv
-- lives there — per-region snippets/anchors come free and no per-doc
-- reindex pipeline is needed. TRIGGER-maintained (not a generated
-- column) so the backfill can run in batches on a large table instead
-- of one giant table rewrite; the query shape is identical either way.
--
-- Run after sites.sql. The backfill loop at the bottom is safe to
-- re-run; run CREATE INDEX steps during low traffic.

-- Strip tags + script/style bodies for indexing. IMMUTABLE so it could
-- back a generated column later without changing callers.
create or replace function html_docs_strip_tags(html text) returns text
language sql immutable as $$
  select regexp_replace(
           regexp_replace(coalesce(html, ''),
             '<(script|style)[^>]*>.*?</\1>', ' ', 'gis'),
           '<[^>]+>', ' ', 'g')
$$;

-- ── Region text vectors ────────────────────────────────────────────────

alter table editable_regions add column if not exists tsv tsvector;

create or replace function editable_regions_tsv_update() returns trigger
language plpgsql as $$
begin
  new.tsv := to_tsvector('english', left(html_docs_strip_tags(new.content), 100000));
  return new;
end $$;

drop trigger if exists editable_regions_tsv_trigger on editable_regions;
create trigger editable_regions_tsv_trigger
  before insert or update of content on editable_regions
  for each row execute function editable_regions_tsv_update();

-- GIN index (use CONCURRENTLY in production: run this statement alone,
-- outside a transaction).
create index if not exists editable_regions_tsv_idx
  on editable_regions using gin (tsv);

-- ── Title vectors ──────────────────────────────────────────────────────

alter table documents add column if not exists title_tsv tsvector;

create or replace function documents_title_tsv_update() returns trigger
language plpgsql as $$
begin
  new.title_tsv := to_tsvector('english', coalesce(new.title, ''));
  return new;
end $$;

drop trigger if exists documents_title_tsv_trigger on documents;
create trigger documents_title_tsv_trigger
  before insert or update of title on documents
  for each row execute function documents_title_tsv_update();

create index if not exists documents_title_tsv_idx
  on documents using gin (title_tsv);

-- ── Search RPC ─────────────────────────────────────────────────────────
--
-- Ranks per document: 4× title match + best region match; returns the
-- best region's headline as the snippet. Scope with p_site_id (site
-- search) or p_owner_id (workspace search); at least one is required by
-- the API layer.

create or replace function search_pages(
  p_query    text,
  p_site_id  uuid default null,
  p_owner_id uuid default null,
  p_limit    int  default 20
) returns table (
  document_id uuid,
  title       text,
  page_slug   text,
  site_id     uuid,
  published_slug text,
  score       real,
  snippet     text
)
language sql stable as $$
  with q as (select websearch_to_tsquery('english', p_query) as tsq),
  -- Scope before ranking. Carry only the winning region id through the
  -- sort, then strip markup and generate a headline once per returned hit.
  scoped as (
    select d.id, d.title, d.page_slug, d.site_id, d.published_slug, d.title_tsv
    from documents d
    where d.parent_document_id is null
      and (p_site_id is null or (d.site_id = p_site_id and d.page_slug is not null))
      and (p_owner_id is null or d.owner_id = p_owner_id)
  ),
  region_hits as (
    select distinct on (r.document_id)
           r.document_id, r.id as region_id, ts_rank(r.tsv, q.tsq) as region_rank
    from scoped d join editable_regions r on r.document_id = d.id cross join q
    where r.tsv @@ q.tsq
    order by r.document_id, region_rank desc, r.id
  ),
  winners as (
    select d.id, d.title, d.page_slug, d.site_id, d.published_slug, rh.region_id,
           (coalesce(ts_rank(d.title_tsv, q.tsq), 0) * 4 +
             coalesce(rh.region_rank, 0))::real as score
    from scoped d cross join q left join region_hits rh on rh.document_id = d.id
    where d.title_tsv @@ q.tsq or rh.region_id is not null
    order by score desc, d.id
    limit greatest(1, least(p_limit, 50))
  )
  select w.id, w.title, w.page_slug, w.site_id, w.published_slug, w.score,
         case when w.region_id is not null then
           ts_headline('english', left(html_docs_strip_tags(r.content), 4000),
                       q.tsq, 'MaxWords=24, MinWords=8, MaxFragments=1')
         end
  from winners w cross join q left join editable_regions r on r.id = w.region_id
  order by w.score desc, w.id
$$;

-- ── Backfill (batched; re-run until it reports 0 rows) ────────────────
--
-- Each run vectorizes up to 5000 unindexed regions. Loop this statement
-- (psql \watch or a script) until done; it never locks the whole table.

-- update editable_regions
-- set tsv = to_tsvector('english', left(html_docs_strip_tags(content), 100000))
-- where id in (
--   select id from editable_regions where tsv is null limit 5000
-- );

-- update documents
-- set title_tsv = to_tsvector('english', coalesce(title, ''))
-- where id in (
--   select id from documents where title_tsv is null limit 5000
-- );

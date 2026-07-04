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
  region_hits as (
    select r.document_id,
           max(ts_rank(r.tsv, q.tsq)) as region_rank,
           (array_agg(
              ts_headline('english',
                left(html_docs_strip_tags(r.content), 4000), q.tsq,
                'MaxWords=24, MinWords=8, MaxFragments=1')
              order by ts_rank(r.tsv, q.tsq) desc
            ))[1] as best_snippet
    from editable_regions r, q
    where r.tsv @@ q.tsq
    group by r.document_id
  ),
  title_hits as (
    select d.id as document_id, ts_rank(d.title_tsv, q.tsq) as title_rank
    from documents d, q
    where d.title_tsv @@ q.tsq
  ),
  merged as (
    select coalesce(rh.document_id, th.document_id) as document_id,
           coalesce(th.title_rank, 0) * 4 + coalesce(rh.region_rank, 0) as score,
           rh.best_snippet
    from region_hits rh
    full outer join title_hits th on th.document_id = rh.document_id
  )
  select d.id, d.title, d.page_slug, d.site_id, d.published_slug,
         m.score, m.best_snippet
  from merged m
  join documents d on d.id = m.document_id
  where d.parent_document_id is null
    and (p_site_id is null or d.site_id = p_site_id)
    and (p_owner_id is null or d.owner_id = p_owner_id)
  order by m.score desc
  limit greatest(1, least(p_limit, 50))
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

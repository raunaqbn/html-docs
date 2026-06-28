-- Per-(document, viewer) view tracking. Ported from meta_docs.
--
-- Backs two editor surfaces:
--   • "currently viewing" presence (recency: heartbeat in the last 45s)
--   • owner-facing view stats chip (lifetime total views + unique viewers)
--
-- One UPSERTed row per (document, viewer) serves both: `last_viewed_at`
-- drives presence, the aggregate of `view_count` drives stats.
--
-- This complements the existing site-wide `page_views` table (anonymous,
-- append-only, admin analytics) — `document_views` is per-doc and
-- per-identified-viewer, surfaced to the document owner.
--
-- Idempotent: safe to re-run.

create table if not exists document_views (
  id             uuid primary key default gen_random_uuid(),
  document_id    uuid not null references documents (id) on delete cascade,
  -- Identified viewer (Supabase auth user id). Anonymous opens are not
  -- recorded here (they flow to page_views instead).
  viewer_id      uuid not null,
  viewer_name    text,
  viewer_email   text,
  view_count     integer not null default 1,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at  timestamptz not null default now(),
  unique (document_id, viewer_id)
);

-- Presence sweep: "who viewed this doc recently", and the stats aggregate.
create index if not exists document_views_doc_idx
  on document_views (document_id, last_viewed_at desc);

comment on table document_views is
  'Per-(document, viewer) view rows. Powers currently-viewing presence and the owner view-stats chip.';

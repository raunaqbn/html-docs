-- Standalone line/selection highlights (distinct from comment highlights).
--
-- A highlight marks a passage as notable WITHOUT starting a comment thread —
-- and records WHO highlighted it, so teammates can see that a colleague flagged
-- a line. Anchoring mirrors document_comments: region_key + selected_text +
-- anchor_offset (Nth-occurrence disambiguation). Attribution is user_id +
-- user_name (denormalized display name, matching the comments convention).
--
-- RLS is disabled app-wide; access is enforced in the action layer.
-- Idempotent: safe to re-run.

create table if not exists highlights (
  id            uuid primary key default gen_random_uuid(),
  document_id   uuid not null references documents (id) on delete cascade,
  region_key    text not null,
  selected_text text not null,
  anchor_offset integer,
  -- 'note' colour for now; kept for future palette support.
  color         text not null default 'yellow',
  user_id       uuid,
  user_name     text,
  created_at    timestamptz not null default now()
);

create index if not exists highlights_doc_idx on highlights (document_id);

comment on table highlights is
  'Standalone selection highlights with author attribution (who flagged the line). Separate from comment threads.';

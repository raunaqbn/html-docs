-- Emoji reactions on comments.
--
-- One row per (comment, user, emoji). A user can add several distinct emoji to
-- a comment but not the same emoji twice (unique constraint). Reactions are
-- attributed (user_id + user_name) so the UI can show who reacted.
--
-- RLS is disabled app-wide; access is enforced in the action layer.
-- Idempotent: safe to re-run.

create table if not exists comment_reactions (
  id          uuid primary key default gen_random_uuid(),
  comment_id  uuid not null references document_comments (id) on delete cascade,
  user_id     uuid,
  user_name   text,
  emoji       text not null,
  created_at  timestamptz not null default now()
);

-- One (comment, user, emoji) reaction; the toggle relies on this.
create unique index if not exists comment_reactions_unique
  on comment_reactions (comment_id, user_id, emoji);
create index if not exists comment_reactions_comment_idx
  on comment_reactions (comment_id);

comment on table comment_reactions is
  'Emoji reactions on document_comments, one row per (comment, user, emoji).';

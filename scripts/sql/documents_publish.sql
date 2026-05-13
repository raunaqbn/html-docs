-- Hosted-page publishing: lets a user pick a memorable slug and serve
-- their doc as a public HTML page at /site/<slug>.
--
-- Two columns:
--   • published_slug — the user-facing handle. Indexed unique (only
--     when not null) so multiple unpublished docs can coexist freely
--     and slug uniqueness is enforced at the DB layer regardless of
--     race conditions in the publish action.
--   • published_at   — the truth-bit. NULL = unpublished, NOT NULL =
--     live. Kept separate from `visibility` because publishing is
--     orthogonal to the editor / share-viewer access model: a user
--     can keep their doc visibility=private (so /d/<id> is locked)
--     and still publish at /site/<slug> (the slug IS the public
--     knowledge in that case).
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists published_slug text,
  add column if not exists published_at  timestamptz;

create unique index if not exists documents_published_slug_idx
  on documents (published_slug)
  where published_slug is not null;

comment on column documents.published_slug is
  'User-chosen handle for the hosted page at /site/<slug>. Lowercase letters / digits / hyphens, 3-60 chars. Unique across all docs. NULL = unpublished.';
comment on column documents.published_at is
  'Timestamp the doc was last published. NULL = unpublished. Kept separate from the visibility column because hosting is orthogonal to the editor access model.';

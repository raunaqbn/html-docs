-- Anyone-with-link can edit. Today the share viewer at /d/<id> is
-- always read-only (DocumentViewer is mounted with isShared=true).
-- The per-user collaborator invite flow exists but is broken; until
-- that's fixed, the simplest path to give a non-owner edit access is
-- to flip a single boolean on the doc and let anyone who can VIEW
-- the share link also edit.
--
-- Only meaningful when visibility != 'private' (private docs aren't
-- viewable by non-owners at /d/<id> regardless of this flag).
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists share_can_edit boolean not null default false;

comment on column documents.share_can_edit is
  'When true and the doc is visibility=public OR (visibility=unlisted AND viewer presents the matching share_token), the share viewer at /d/<id> mounts the editor in EDIT mode instead of read-only. Only the owner can change this flag. No effect on visibility=private docs (those aren''t viewable by non-owners anyway).';

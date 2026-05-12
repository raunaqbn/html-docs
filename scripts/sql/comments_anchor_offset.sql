-- Adds positional disambiguation for comment highlights.
--
-- Why: when a comment's selected_text appears multiple times in the doc
-- (e.g. "AVGO" repeated across 30 daily cards in a trading plan), we
-- previously had no way to know which occurrence the user actually
-- clicked. The highlight would always wrap the first match, so a comment
-- on Day 9's "AVGO" appeared on Day 3's "AVGO".
--
-- anchor_offset is the zero-based index of the matching text node within
-- the document at the time the comment was created. The iframe editor
-- computes it on right-click and the server persists it. Highlight
-- application uses it to pick the Nth occurrence instead of the first.
--
-- NULL means "comment was created before this column existed" — code
-- treats those as occurrence 0 (first match) for backward compat.
--
-- Idempotent: safe to re-run.

alter table document_comments
  add column if not exists anchor_offset integer;

comment on column document_comments.anchor_offset is
  'Zero-based occurrence index of selected_text within the doc at comment-creation time. Used to disambiguate when selected_text appears in multiple places.';

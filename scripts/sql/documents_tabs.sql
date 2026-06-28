-- Multi-tab documents (ported from meta_docs).
--
-- A "tab" is modelled as a child document linked to its parent (root)
-- document. This deliberately reuses the entire existing document
-- pipeline — regions, saves, comments, versions, presence — per tab,
-- with zero changes to that machinery. Switching tabs loads the child
-- document the same way any document loads.
--
--   • parent_document_id — null for a root document; the root's id for
--     each additional tab. ON DELETE CASCADE so deleting a root removes
--     its tabs.
--   • tab_title — label shown in the tab rail (falls back to title).
--   • tab_position — orders the tabs in the rail (root is implicitly 0).
--
-- Child (tab) documents are hidden from the dashboard listing (which
-- filters `parent_document_id is null`) so the library shows one entry
-- per multi-tab document.
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists parent_document_id uuid
    references documents (id) on delete cascade;

alter table documents
  add column if not exists tab_title text;

alter table documents
  add column if not exists tab_position integer not null default 0;

-- Tab-rail query: "all tabs for this root, in order".
create index if not exists documents_parent_idx
  on documents (parent_document_id, tab_position);

comment on column documents.parent_document_id is
  'Root document id for a tab; null for a top-level document. See documents_tabs.sql.';

-- Add documents.workspace_id — tags a document into a workspace, making it
-- readable by all workspace members (access resolved in
-- lib/access/workspace-access.ts). NULL = personal (the default; unchanged
-- behavior for every existing doc). The document keeps its original owner_id
-- (creator) regardless. ON DELETE SET NULL so deleting a workspace returns its
-- docs to the owner's personal space rather than destroying them.
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists workspace_id uuid references workspaces (id) on delete set null;

create index if not exists documents_workspace_idx on documents (workspace_id);

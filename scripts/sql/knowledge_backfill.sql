-- Queue every existing owned/workspace root document that does not yet have a
-- semantic chunk. This is the one-time bridge for documents created before the
-- knowledge index and is deliberately idempotent: re-running it only refreshes
-- an existing pending job or creates a new one when a stale done/error job is
-- the only prior record.
--
-- Requires: workspace_index_jobs.sql and document_chunks.sql.

insert into workspace_index_jobs (
  document_id,
  workspace_id,
  state,
  attempts,
  run_after
)
select
  d.id,
  d.workspace_id,
  'pending',
  0,
  now()
from documents d
where d.parent_document_id is null
  and (d.owner_id is not null or d.workspace_id is not null)
  and not exists (
    select 1
    from document_chunks c
    where c.document_id = d.id
  )
on conflict (document_id) where state = 'pending'
do update set
  workspace_id = excluded.workspace_id,
  attempts = 0,
  run_after = least(workspace_index_jobs.run_after, now());

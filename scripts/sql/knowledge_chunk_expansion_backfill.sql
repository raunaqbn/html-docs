-- Reindex documents that reached the original 50-chunk ceiling before the
-- indexer expanded to 200 chunks per document. The timestamp makes this a
-- one-time, idempotent migration: rows rewritten by the expanded indexer no
-- longer satisfy the cutoff, even when a document naturally has 50 chunks.
--
-- Requires: workspace_index_jobs.sql and document_chunks.sql.

-- Reuse the newest settled job when one exists. This keeps the queue compact
-- on installations that retain completed jobs indefinitely.
with capped as (
  select c.document_id
  from document_chunks c
  join documents d on d.id = c.document_id
  where d.owner_id is not null or d.workspace_id is not null
  group by c.document_id
  having count(*) = 50
    and max(c.updated_at) < timestamptz '2026-08-14 09:37:00+00'
), reusable as (
  select distinct on (j.document_id) j.id
  from workspace_index_jobs j
  join capped c on c.document_id = j.document_id
  where j.state <> 'pending'
    and not exists (
      select 1
      from workspace_index_jobs pending
      where pending.document_id = j.document_id
        and pending.state = 'pending'
    )
  order by j.document_id, j.created_at desc
)
update workspace_index_jobs j
set state = 'pending', attempts = 0, run_after = now()
from reusable r
where j.id = r.id;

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
join document_chunks c on c.document_id = d.id
where d.owner_id is not null or d.workspace_id is not null
group by d.id, d.workspace_id
having count(*) = 50
  and max(c.updated_at) < timestamptz '2026-08-14 09:37:00+00'
on conflict (document_id) where state = 'pending'
do update set
  workspace_id = excluded.workspace_id,
  attempts = 0,
  run_after = least(workspace_index_jobs.run_after, now());

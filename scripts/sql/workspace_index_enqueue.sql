-- Event-driven enqueue for the workspace semantic indexer. Instead of waiting
-- for the cron's reconcile pass, a content edit (editable_regions) or a doc
-- being added to a workspace enqueues a workspace_index_jobs row immediately;
-- the cron worker (app/api/cron/workspace-index) drains them. Deduped to at most
-- one pending job per document so a burst of edits doesn't flood the queue.
--
-- Pure DB triggers — no shared application code touched. Idempotent.

-- Enqueue when a workspace doc's content changes.
create or replace function enqueue_workspace_reindex() returns trigger as $$
declare
  ws uuid;
begin
  select workspace_id into ws from documents where id = new.document_id;
  if ws is not null then
    if not exists (
      select 1 from workspace_index_jobs
      where document_id = new.document_id and state = 'pending'
    ) then
      insert into workspace_index_jobs (document_id, workspace_id, state)
      values (new.document_id, ws, 'pending');
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists editable_regions_reindex_trigger on editable_regions;
create trigger editable_regions_reindex_trigger
  after insert or update of content on editable_regions
  for each row execute function enqueue_workspace_reindex();

-- Enqueue when a document is (re)assigned to a workspace.
create or replace function enqueue_workspace_reindex_on_doc() returns trigger as $$
begin
  if new.workspace_id is not null
     and new.workspace_id is distinct from old.workspace_id then
    if not exists (
      select 1 from workspace_index_jobs
      where document_id = new.id and state = 'pending'
    ) then
      insert into workspace_index_jobs (document_id, workspace_id, state)
      values (new.id, new.workspace_id, 'pending');
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists documents_workspace_reindex_trigger on documents;
create trigger documents_workspace_reindex_trigger
  after update of workspace_id on documents
  for each row execute function enqueue_workspace_reindex_on_doc();

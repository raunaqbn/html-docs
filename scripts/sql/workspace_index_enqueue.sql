-- Event-driven enqueue for the workspace semantic indexer. Instead of waiting
-- for the cron's reconcile pass, a content edit (editable_regions) or a doc
-- being added to a workspace enqueues a workspace_index_jobs row immediately;
-- the cron worker (app/api/cron/workspace-index) drains them. Deduped to at most
-- one pending job per document so a burst of edits doesn't flood the queue.
--
-- Pure DB triggers — no shared application code touched. Idempotent.

-- Enqueue when a document's region content changes. Personal documents are
-- included because account-level agent search is semantic too.
create or replace function enqueue_workspace_reindex() returns trigger as $$
declare
  ws uuid;
  doc_id uuid;
begin
  doc_id := coalesce(new.document_id, old.document_id);
  select workspace_id into ws from documents where id = doc_id;
  -- No document: this region delete is the cascade from deleting the document
  -- itself. There is nothing left to reindex, and enqueueing would violate the
  -- workspace_index_jobs FK and roll the document delete back.
  if not found then
    return old;
  end if;
  insert into workspace_index_jobs (document_id, workspace_id, state)
  values (doc_id, ws, 'pending')
  on conflict (document_id) where state = 'pending'
  do update set
    workspace_id = excluded.workspace_id,
    attempts = 0,
    run_after = least(workspace_index_jobs.run_after, now());
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists editable_regions_reindex_trigger on editable_regions;
create trigger editable_regions_reindex_trigger
  after insert or delete or update of content on editable_regions
  for each row execute function enqueue_workspace_reindex();

-- Structured/Yjs documents write their searchable projection here rather than
-- editable_regions. Reindex whenever the durable plain-text projection moves.
create or replace function enqueue_structured_workspace_reindex() returns trigger as $$
declare
  ws uuid;
begin
  select workspace_id into ws from documents where id = new.document_id;
  insert into workspace_index_jobs (document_id, workspace_id, state)
  values (new.document_id, ws, 'pending')
  on conflict (document_id) where state = 'pending'
  do update set
    workspace_id = excluded.workspace_id,
    attempts = 0,
    run_after = least(workspace_index_jobs.run_after, now());
  return new;
end;
$$ language plpgsql;

drop trigger if exists structured_projection_reindex_trigger
  on structured_document_projections;
create trigger structured_projection_reindex_trigger
  after insert or update of plain_text on structured_document_projections
  for each row execute function enqueue_structured_workspace_reindex();

-- Enqueue when a document is (re)assigned to a workspace.
create or replace function enqueue_workspace_reindex_on_doc() returns trigger as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    insert into workspace_index_jobs (document_id, workspace_id, state)
    values (new.id, new.workspace_id, 'pending')
    on conflict (document_id) where state = 'pending'
    do update set
      workspace_id = excluded.workspace_id,
      attempts = 0,
      run_after = least(workspace_index_jobs.run_after, now());
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists documents_workspace_reindex_trigger on documents;
create trigger documents_workspace_reindex_trigger
  after update of workspace_id on documents
  for each row execute function enqueue_workspace_reindex_on_doc();

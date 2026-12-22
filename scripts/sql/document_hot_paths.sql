-- PostgreSQL 15+. Apply AFTER region_yjs_collaboration.sql and sites.sql.
-- Run via psql with ON_ERROR_STOP=1, without an enclosing transaction.
-- Check for equivalent indexes under different names first. CONCURRENTLY
-- keeps writes available. Check pg_index.indisvalid after any interruption.
create index concurrently if not exists documents_owner_updated_id_idx
  on public.documents (owner_id, updated_at desc, id);
create index concurrently if not exists document_comments_doc_created_id_idx
  on public.document_comments (document_id, created_at, id);
create index concurrently if not exists documents_site_nav_idx
  on public.documents (site_id, page_position, id)
  where parent_document_id is null and page_slug is not null;

-- Keep exactly the same revision delta (+1 per row), but lock/update each
-- affected document once per statement for bulk inserts/deletes. UPDATE OF
-- content still uses the original trigger, including projections and upserts.
-- Roll back this transaction on lock contention or missing prerequisites.
begin;
set local lock_timeout = '2s';

create or replace function public.bump_region_batch_revisions()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.documents d
     set content_revision = d.content_revision + batch.delta
    from (select document_id, count(*) as delta
            from affected_regions group by document_id) batch
   where d.id = batch.document_id;
  return null;
end;
$$;
revoke all on function public.bump_region_batch_revisions() from public;

drop trigger if exists editable_regions_content_revision on public.editable_regions;
drop trigger if exists editable_regions_insert_revision on public.editable_regions;
drop trigger if exists editable_regions_delete_revision on public.editable_regions;
create trigger editable_regions_content_revision after update of content
  on public.editable_regions for each row
  execute function public.bump_document_content_revision();
create trigger editable_regions_insert_revision after insert
  on public.editable_regions referencing new table as affected_regions
  for each statement execute function public.bump_region_batch_revisions();
create trigger editable_regions_delete_revision after delete
  on public.editable_regions referencing old table as affected_regions
  for each statement execute function public.bump_region_batch_revisions();
commit;

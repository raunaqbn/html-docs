-- Image upload: a Supabase Storage bucket that backs the editor's
-- image block. Known object URLs are public so rendered <img src> tags work
-- for visitors, but object metadata/listing is not public. Owner-write means only
-- the doc's owner can add/replace/delete images for that doc.
--
-- Path scheme: {document_id}/{uuid}.{ext}
--   The doc-id prefix is what the RLS policies join through to
--   verify ownership without us having to maintain a separate
--   image-ownership table.
--
-- Idempotent: safe to re-run.

-- 1) Bucket
insert into storage.buckets (id, name, public)
values ('doc-images', 'doc-images', true)
on conflict (id) do nothing;

-- 2) Do not grant SELECT on storage.objects. A public bucket serves an object
--    when its unguessable path is known; this policy is unnecessary for that
--    download path and would let anonymous clients enumerate every object.
drop policy if exists "doc-images public read" on storage.objects;

-- Helper: extract the {document_id} prefix from the object name and
-- look up the owner. The path is `{uuid}/{filename}` where the first
-- segment is the document id.
--
-- We define the policies via inline subqueries rather than a SQL
-- function so the policy definition is self-contained and survives
-- bucket re-runs without needing to manage function deps.

-- 3) Write policies — INSERT/UPDATE/DELETE require the caller to own
--    the document the path is under. `auth.uid()` is the caller's
--    user id; we join through documents.owner_id.
--
--    `split_part(name, '/', 1)::uuid` is the document id segment of
--    the object name.

drop policy if exists "doc-images owner insert" on storage.objects;
create policy "doc-images owner insert"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'doc-images'
  and exists (
    select 1
    from documents d
    where d.id = split_part(name, '/', 1)::uuid
      and d.owner_id = auth.uid()
  )
);

drop policy if exists "doc-images owner update" on storage.objects;
create policy "doc-images owner update"
on storage.objects for update
to authenticated
using (
  bucket_id = 'doc-images'
  and exists (
    select 1
    from documents d
    where d.id = split_part(name, '/', 1)::uuid
      and d.owner_id = auth.uid()
  )
);

drop policy if exists "doc-images owner delete" on storage.objects;
create policy "doc-images owner delete"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'doc-images'
  and exists (
    select 1
    from documents d
    where d.id = split_part(name, '/', 1)::uuid
      and d.owner_id = auth.uid()
  )
);

comment on policy "doc-images owner insert" on storage.objects is
  'Only the owner of the document the upload path is under can insert.';

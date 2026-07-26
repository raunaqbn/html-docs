-- Enable Supabase Realtime on editable_regions AND documents so live region
-- content plus structural shell changes (insert/move/delete/convert) sync
-- when COLLAB_BACKEND = 'supabase' (see lib/collab-backend.ts and
-- hooks/use-supabase-regions.ts). Run this once against your Supabase
-- project via the SQL Editor (Dashboard → SQL → New query → paste → Run),
-- or toggle Realtime for the table under Database → Replication.
--
-- Without this, the client subscription succeeds but no row-change events
-- are ever delivered, so edits made in one session never appear in another
-- (until a full reload re-reads the table). This mirrors the one-time setup
-- already required for document_comments.
--
-- Idempotent: adding a table that's already in the publication errors, so we
-- guard on the catalog first.

do $$
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise notice
      'supabase_realtime publication not found; run this script on the Supabase project database';
    return;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'editable_regions'
  ) then
    alter publication supabase_realtime add table public.editable_regions;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'documents'
  ) then
    alter publication supabase_realtime add table public.documents;
  end if;

  -- DELETE events need the old region_key to remove the corresponding
  -- Liveblocks entry when the optional Liveblocks backend is active.
  alter table public.editable_regions replica identity full;
end
$$;

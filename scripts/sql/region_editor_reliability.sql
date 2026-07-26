-- Atomic persistence primitives for the shell + editable_regions editor.
--
-- Apply in Supabase before enabling the hardened region editor in production.
-- The web action detects an older database and temporarily falls back to the
-- legacy writes, but this migration is what removes partial structural edits.

create or replace function public.apply_region_mutation(
  p_document_id uuid,
  p_expected_html text,
  p_new_html text,
  p_update_regions jsonb default '{}'::jsonb,
  p_insert_regions jsonb default '{}'::jsonb,
  p_delete_region_keys text[] default '{}'::text[]
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := timezone('utc', now());
begin
  update public.documents
     set html_content = p_new_html,
         updated_at = v_now
   where id = p_document_id
     and html_content is not distinct from p_expected_html;

  if not found then
    return false;
  end if;

  update public.editable_regions as region
     set content = changes.value,
         updated_at = v_now
    from jsonb_each_text(coalesce(p_update_regions, '{}'::jsonb)) as changes(key, value)
   where region.document_id = p_document_id
     and region.region_key = changes.key;

  insert into public.editable_regions (
    document_id,
    region_key,
    content,
    created_at,
    updated_at
  )
  select
    p_document_id,
    inserts.key,
    inserts.value,
    v_now,
    v_now
  from jsonb_each_text(coalesce(p_insert_regions, '{}'::jsonb)) as inserts(key, value);

  delete from public.editable_regions
   where document_id = p_document_id
     and region_key = any(coalesce(p_delete_region_keys, '{}'::text[]));

  return true;
end;
$$;

revoke all on function public.apply_region_mutation(
  uuid,
  text,
  text,
  jsonb,
  jsonb,
  text[]
) from public;

do $roles$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.apply_region_mutation(uuid, text, text, jsonb, jsonb, text[]) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.apply_region_mutation(uuid, text, text, jsonb, jsonb, text[]) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.apply_region_mutation(uuid, text, text, jsonb, jsonb, text[]) to service_role';
  end if;
end
$roles$;

create or replace function public.restore_region_snapshot(
  p_document_id uuid,
  p_expected_html text,
  p_new_html text,
  p_regions jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := timezone('utc', now());
begin
  update public.documents
     set html_content = p_new_html,
         updated_at = v_now
   where id = p_document_id
     and html_content is not distinct from p_expected_html;

  if not found then
    return false;
  end if;

  delete from public.editable_regions
   where document_id = p_document_id
     and not exists (
       select 1
       from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) as snapshot(key, value)
       where snapshot.key = editable_regions.region_key
     );

  insert into public.editable_regions (
    document_id,
    region_key,
    content,
    created_at,
    updated_at
  )
  select
    p_document_id,
    snapshot.key,
    snapshot.value,
    v_now,
    v_now
  from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) as snapshot(key, value)
  on conflict (document_id, region_key)
  do update set
    content = excluded.content,
    updated_at = excluded.updated_at;

  return true;
end;
$$;

revoke all on function public.restore_region_snapshot(
  uuid,
  text,
  text,
  jsonb
) from public;

do $roles$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.restore_region_snapshot(uuid, text, text, jsonb) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.restore_region_snapshot(uuid, text, text, jsonb) from authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.restore_region_snapshot(uuid, text, text, jsonb) to service_role';
  end if;
end
$roles$;

notify pgrst, 'reload schema';

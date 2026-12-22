-- Compatibility-safe Yjs backing for imported and agent-authored HTML.
--
-- The original HTML shell remains canonical. Only eligible editable-region
-- text is represented in Yjs; rich/custom HTML continues through the legacy
-- region path. Region keys never change, so comments/highlights keep their
-- anchors. Idempotent and safe to run more than once.

alter table public.documents
  add column if not exists region_sync_engine text not null default 'legacy';

alter table public.documents
  add column if not exists source_artifact_html text;

alter table public.documents
  add column if not exists source_html_sha256 text;

alter table public.documents
  add column if not exists source_html text;

alter table public.documents
  add column if not exists content_revision bigint not null default 1;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'documents_region_sync_engine_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_region_sync_engine_check
      check (region_sync_engine in ('legacy', 'yjs'));
  end if;
end
$$;

comment on column public.documents.region_sync_engine is
  'Realtime content protocol for region documents. The renderer and HTML shell remain unchanged.';

comment on column public.documents.source_artifact_html is
  'Exact imported/agent-published source. Unlike source_html, this is not a SPA resnapshot signal and is never preferred over edited regions.';

comment on column public.documents.source_html_sha256 is
  'SHA-256 of the immutable source artifact captured at import/agent publish time.';

comment on column public.documents.content_revision is
  'Monotonic document revision used by conditional agent replacement requests.';

create table if not exists public.region_yjs_documents (
  document_id uuid primary key references public.documents(id) on delete cascade,
  generation uuid not null default gen_random_uuid(),
  state_base64 text not null,
  last_projected_update_id bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.region_yjs_documents
  add column if not exists generation uuid not null default gen_random_uuid();

create table if not exists public.region_yjs_updates (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents(id) on delete cascade,
  update_base64 text not null,
  update_hash text not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, update_hash)
);

create index if not exists region_yjs_updates_document_idx
  on public.region_yjs_updates (document_id, id);

alter table public.region_yjs_documents enable row level security;
alter table public.region_yjs_updates enable row level security;

-- Region writes advance the document-level compare-and-swap revision without
-- changing documents.updated_at on the hot typing path.
create or replace function public.bump_document_content_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.documents
    set content_revision = content_revision + 1
    where id = old.document_id;
    return old;
  end if;

  update public.documents
  set content_revision = content_revision + 1
  where id = new.document_id;
  return new;
end;
$$;

-- A replay restores the original trigger. Reapply document_hot_paths.sql last.
drop trigger if exists editable_regions_insert_revision on public.editable_regions;
drop trigger if exists editable_regions_delete_revision on public.editable_regions;
drop trigger if exists editable_regions_content_revision
  on public.editable_regions;

create trigger editable_regions_content_revision
after insert or update of content or delete on public.editable_regions
for each row execute function public.bump_document_content_revision();

-- Shell-only structural edits and title edits also participate in the same
-- monotonic revision. Merely touching updated_at does not invalidate an
-- agent's conditional content update.
create or replace function public.bump_document_row_content_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.html_content is distinct from old.html_content
     or new.title is distinct from old.title then
    new.content_revision := old.content_revision + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists documents_content_revision
  on public.documents;

create trigger documents_content_revision
before update of html_content, title on public.documents
for each row execute function public.bump_document_row_content_revision();

-- Replace shell + rows in one transaction, guarded by content_revision. The
-- collaboration generation is destroyed inside the transaction and rebuilt
-- afterward, so queued/offline updates from the old HTML cannot cross into
-- the replacement.
create or replace function public.replace_region_document(
  p_document_id uuid,
  p_expected_revision bigint,
  p_new_html text,
  p_regions jsonb,
  p_title text default null,
  p_source_artifact_html text default null,
  p_source_html_sha256 text default null,
  p_spa_source_html text default null
)
returns bigint
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  current_revision bigint;
  next_revision bigint;
begin
  select d.content_revision
  into current_revision
  from public.documents d
  where d.id = p_document_id
    and coalesce(d.editor_engine, 'regions') = 'regions'
  for update;

  if current_revision is null then
    raise exception 'Document not found';
  end if;
  if current_revision <> p_expected_revision then
    return null;
  end if;
  if jsonb_typeof(coalesce(p_regions, '{}'::jsonb)) <> 'object' then
    raise exception 'Regions must be a JSON object';
  end if;
  if exists (
    select 1
    from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) incoming
    where incoming.key !~ '^region-[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'
  ) then
    raise exception 'Invalid editable region key';
  end if;

  update public.documents
  set html_content = p_new_html,
      title = coalesce(nullif(btrim(p_title), ''), title),
      source_artifact_html = p_source_artifact_html,
      source_html_sha256 = p_source_html_sha256,
      source_html = p_spa_source_html,
      region_sync_engine = 'legacy',
      updated_at = now()
  where id = p_document_id;

  delete from public.region_yjs_updates where document_id = p_document_id;
  delete from public.region_yjs_documents where document_id = p_document_id;
  delete from public.editable_regions where document_id = p_document_id;

  insert into public.editable_regions (document_id, region_key, content)
  select p_document_id, incoming.key, incoming.value
  from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) incoming;

  select content_revision
  into next_revision
  from public.documents
  where id = p_document_id;
  return next_revision;
end;
$$;

-- Return a fresh generation token rather than a boolean. Clients attach it
-- to every update; a full replacement changes it and makes old updates fail.
drop function if exists public.initialize_region_yjs_document(uuid, text);
drop function if exists public.initialize_region_yjs_document(uuid, bigint, text);

create function public.initialize_region_yjs_document(
  p_document_id uuid,
  p_expected_revision bigint,
  p_state_base64 text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_generation uuid := gen_random_uuid();
  current_revision bigint;
begin
  select content_revision
  into current_revision
  from public.documents
  where id = p_document_id
    and coalesce(editor_engine, 'regions') = 'regions'
  for update;

  if current_revision is null
     or current_revision <> p_expected_revision then
    return null;
  end if;

  delete from public.region_yjs_updates where document_id = p_document_id;

  insert into public.region_yjs_documents (
    document_id,
    generation,
    state_base64,
    last_projected_update_id,
    updated_at
  )
  values (p_document_id, next_generation, p_state_base64, 0, now())
  on conflict (document_id) do update
    set generation = excluded.generation,
        state_base64 = excluded.state_base64,
        last_projected_update_id = 0,
        updated_at = now();

  update public.documents
  set region_sync_engine = 'yjs'
  where id = p_document_id;

  return next_generation::text;
end;
$$;

drop function if exists public.append_region_yjs_update(uuid, text, text, uuid);
drop function if exists public.append_region_yjs_update(uuid, uuid, text, text, uuid);

create or replace function public.append_region_yjs_update(
  p_document_id uuid,
  p_generation uuid,
  p_update_base64 text,
  p_update_hash text,
  p_user_id uuid default null,
  p_expected_revision bigint default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  update_id bigint;
  current_revision bigint;
begin
  select d.content_revision
  into current_revision
    from public.documents d
    join public.region_yjs_documents y
      on y.document_id = d.id
    where d.id = p_document_id
      and coalesce(d.editor_engine, 'regions') = 'regions'
      and d.region_sync_engine = 'yjs'
      and y.generation = p_generation
  for update;

  if current_revision is null then
    raise exception 'Region Yjs generation is stale for document %', p_document_id;
  end if;
  if p_expected_revision is not null
     and current_revision <> p_expected_revision then
    return null;
  end if;

  insert into public.region_yjs_updates (
    document_id,
    update_base64,
    update_hash,
    user_id
  )
  values (p_document_id, p_update_base64, p_update_hash, p_user_id)
  on conflict (document_id, update_hash) do nothing
  returning id into update_id;

  if update_id is null then
    select id
    into update_id
    from public.region_yjs_updates
    where document_id = p_document_id
      and update_hash = p_update_hash;
  end if;

  return update_id;
end;
$$;

drop function if exists public.project_region_yjs_document(uuid, bigint, jsonb);

create or replace function public.project_region_yjs_document(
  p_document_id uuid,
  p_generation uuid,
  p_through_update_id bigint,
  p_regions jsonb
)
returns boolean
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  current_projection bigint;
  requested_count integer;
  matched_count integer;
begin
  select last_projected_update_id
  into current_projection
  from public.region_yjs_documents
  where document_id = p_document_id
    and generation = p_generation
  for update;

  -- A whole-document replacement won the race. The stale generation must
  -- never project into its new region rows.
  if current_projection is null then
    return false;
  end if;
  if p_through_update_id <= current_projection then
    return false;
  end if;

  select count(*)
  into requested_count
  from jsonb_each_text(coalesce(p_regions, '{}'::jsonb));

  select count(*)
  into matched_count
  from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) incoming
  join public.editable_regions r
    on r.document_id = p_document_id
   and r.region_key = incoming.key;

  if requested_count <> matched_count then
    raise exception 'Region Yjs projection contains an unknown region key';
  end if;

  update public.editable_regions r
  set content = incoming.value,
      updated_at = now()
  from jsonb_each_text(coalesce(p_regions, '{}'::jsonb)) incoming
  where r.document_id = p_document_id
    and r.region_key = incoming.key
    and r.content is distinct from incoming.value;

  update public.region_yjs_documents
  set last_projected_update_id = p_through_update_id,
      updated_at = now()
  where document_id = p_document_id
    and generation = p_generation;

  return true;
end;
$$;

-- Fold a projected prefix into the baseline and prune only that prefix.
-- Updates appended concurrently receive larger ids and remain in the log.
create or replace function public.compact_region_yjs_document(
  p_document_id uuid,
  p_generation uuid,
  p_through_update_id bigint,
  p_state_base64 text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_projection bigint;
begin
  select last_projected_update_id
  into current_projection
  from public.region_yjs_documents
  where document_id = p_document_id
    and generation = p_generation
  for update;

  if current_projection is null
     or current_projection < p_through_update_id then
    return false;
  end if;

  update public.region_yjs_documents
  set state_base64 = p_state_base64,
      updated_at = now()
  where document_id = p_document_id
    and generation = p_generation;

  delete from public.region_yjs_updates
  where document_id = p_document_id
    and id <= p_through_update_id;

  return true;
end;
$$;

create or replace function public.broadcast_region_yjs_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object(
      'update', new.update_base64,
      'hash', new.update_hash,
      'generation', (
        select generation::text
        from public.region_yjs_documents
        where document_id = new.document_id
      ),
      'created_at', new.created_at
    ),
    'yjs-update',
    'region-yjs:' || new.document_id::text,
    true
  );
  return new;
end;
$$;

drop trigger if exists region_yjs_update_broadcast
  on public.region_yjs_updates;

create trigger region_yjs_update_broadcast
after insert on public.region_yjs_updates
for each row execute function public.broadcast_region_yjs_update();

create or replace function public.can_read_region_yjs_realtime_topic(
  requested_topic text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    where requested_topic = 'region-yjs:' || d.id::text
      and d.region_sync_engine = 'yjs'
      and (
        d.owner_id = auth.uid()
        or exists (
          select 1
          from public.document_collaborators dc
          where dc.document_id = d.id
            and (
              dc.user_id = auth.uid()
              or lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
            )
        )
      )
  );
$$;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'realtime'
      and tablename = 'messages'
      and policyname = 'region yjs broadcasts are private'
  ) then
    execute $policy$
      create policy "region yjs broadcasts are private"
        on realtime.messages
        for select
        to authenticated
        using (
          public.can_read_region_yjs_realtime_topic(realtime.topic())
        )
    $policy$;
  end if;
end
$$;

revoke all on function public.bump_document_content_revision() from public;
revoke all on function public.bump_document_row_content_revision() from public;
revoke all on function public.initialize_region_yjs_document(uuid, bigint, text) from public;
revoke all on function public.append_region_yjs_update(uuid, uuid, text, text, uuid, bigint) from public;
revoke all on function public.project_region_yjs_document(uuid, uuid, bigint, jsonb) from public;
revoke all on function public.compact_region_yjs_document(uuid, uuid, bigint, text) from public;
revoke all on function public.replace_region_document(uuid, bigint, text, jsonb, text, text, text, text) from public;
revoke all on function public.broadcast_region_yjs_update() from public;
revoke all on function public.can_read_region_yjs_realtime_topic(text) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.initialize_region_yjs_document(uuid, bigint, text) from anon';
    execute 'revoke all on function public.append_region_yjs_update(uuid, uuid, text, text, uuid, bigint) from anon';
    execute 'revoke all on function public.project_region_yjs_document(uuid, uuid, bigint, jsonb) from anon';
    execute 'revoke all on function public.compact_region_yjs_document(uuid, uuid, bigint, text) from anon';
    execute 'revoke all on function public.replace_region_document(uuid, bigint, text, jsonb, text, text, text, text) from anon';
    execute 'revoke all on function public.can_read_region_yjs_realtime_topic(text) from anon';
  end if;

  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on function public.initialize_region_yjs_document(uuid, bigint, text) from authenticated';
    execute 'revoke all on function public.append_region_yjs_update(uuid, uuid, text, text, uuid, bigint) from authenticated';
    execute 'revoke all on function public.project_region_yjs_document(uuid, uuid, bigint, jsonb) from authenticated';
    execute 'revoke all on function public.compact_region_yjs_document(uuid, uuid, bigint, text) from authenticated';
    execute 'revoke all on function public.replace_region_document(uuid, bigint, text, jsonb, text, text, text, text) from authenticated';
    execute 'grant execute on function public.can_read_region_yjs_realtime_topic(text) to authenticated';
  end if;

  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.initialize_region_yjs_document(uuid, bigint, text) to service_role';
    execute 'grant execute on function public.append_region_yjs_update(uuid, uuid, text, text, uuid, bigint) to service_role';
    execute 'grant execute on function public.project_region_yjs_document(uuid, uuid, bigint, jsonb) to service_role';
    execute 'grant execute on function public.compact_region_yjs_document(uuid, uuid, bigint, text) to service_role';
    execute 'grant execute on function public.replace_region_document(uuid, bigint, text, jsonb, text, text, text, text) to service_role';
  end if;
end
$$;

notify pgrst, 'reload schema';

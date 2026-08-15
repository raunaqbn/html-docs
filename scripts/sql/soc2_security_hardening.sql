-- HTML Docs production database security baseline.
--
-- Purpose:
--   * make every application table fail closed behind RLS;
--   * preserve the small set of browser/session operations the app needs;
--   * remove anonymous access to secrets, tokens, billing, chat, telemetry,
--     integration credentials, webhook configuration, and audit data;
--   * make security-definer RPCs non-public by default;
--   * add metadata-only, append-only audit events for privileged changes.
--
-- This migration is idempotent. Run it after all other scripts/sql migrations.

begin;

-- Untrusted API roles must not be able to create objects in a schema used by
-- SECURITY DEFINER functions. They only need schema usage for PostgREST.
revoke create on schema public from public, anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;

-- Every current application table is protected. A table without a policy is
-- intentionally server-only; the service role remains the sole application
-- path after explicit authorization in a route or server action.
do $block$
declare
  target record;
begin
  for target in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
  loop
    execute format('alter table public.%I enable row level security', target.relname);
  end loop;
end
$block$;

-- New tables created by the migration owner are server-only until a later
-- migration deliberately grants a browser role and adds an RLS policy.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Tenant and document predicates. Fully qualified names plus an empty search
-- path prevent object-shadowing attacks in SECURITY DEFINER functions.
create or replace function public.current_user_can_access_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and coalesce(w.status, 'active') <> 'suspended'
      and (
        w.owner_id = auth.uid()
        or exists (
          select 1
          from public.workspace_members wm
          where wm.workspace_id = w.id
            and coalesce(wm.status, 'active') <> 'suspended'
            and (
              wm.user_id = auth.uid()
              or (
                wm.user_id is null
                and lower(wm.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
            )
        )
        or exists (
          select 1
          from public.workspace_domains wd
          where wd.workspace_id = w.id
            and wd.auto_join = true
            and wd.verified_at is not null
            and lower(wd.domain) = lower(
              split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 2)
            )
        )
      )
      and (
        w.owner_id = auth.uid()
        or not (coalesce(w.require_sso, false) and w.sso_status = 'active')
        or (
          nullif(auth.jwt() ->> 'sso_provider_id', '') is not null
          and auth.jwt() ->> 'sso_provider_id' = w.sso_provider_id
        )
      )
  );
$function$;

create or replace function public.current_user_is_workspace_admin(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and coalesce(w.status, 'active') <> 'suspended'
      and (
        w.owner_id = auth.uid()
        or exists (
          select 1
          from public.workspace_members wm
          where wm.workspace_id = w.id
            and wm.user_id = auth.uid()
            and wm.role in ('owner', 'admin')
            and coalesce(wm.status, 'active') <> 'suspended'
        )
      )
      and (
        w.owner_id = auth.uid()
        or not (coalesce(w.require_sso, false) and w.sso_status = 'active')
        or auth.jwt() ->> 'sso_provider_id' = w.sso_provider_id
      )
  );
$function$;

create or replace function public.current_user_can_read_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.documents requested
    left join public.documents root on root.id = requested.parent_document_id
    where requested.id = p_document_id
      and exists (
        select 1
        from (values
          (requested.id, requested.owner_id, requested.visibility, requested.workspace_id),
          (root.id, root.owner_id, root.visibility, root.workspace_id)
        ) as candidate(id, owner_id, visibility, workspace_id)
        where candidate.id is not null
          and (
            candidate.visibility in ('public', 'unlisted')
            or candidate.owner_id = auth.uid()
            or (auth.uid() is not null and exists (
              select 1
              from public.document_collaborators dc
              where dc.document_id = candidate.id
                and (
                  dc.user_id = auth.uid()
                  or (
                    dc.user_id is null
                    and lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
                  )
                )
            ))
            or (
              candidate.workspace_id is not null
              and public.current_user_can_access_workspace(candidate.workspace_id)
            )
          )
      )
  );
$function$;

create or replace function public.current_user_can_edit_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.documents requested
    left join public.documents root on root.id = requested.parent_document_id
    where requested.id = p_document_id
      and exists (
        select 1
        from (values
          (requested.id, requested.owner_id, requested.workspace_id),
          (root.id, root.owner_id, root.workspace_id)
        ) as candidate(id, owner_id, workspace_id)
        where candidate.id is not null
          and (
            candidate.owner_id = auth.uid()
            or exists (
              select 1
              from public.document_collaborators dc
              where dc.document_id = candidate.id
                and dc.role in ('owner', 'admin', 'editor')
                and (
                  dc.user_id = auth.uid()
                  or (
                    dc.user_id is null
                    and lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
                  )
                )
            )
            or (
              candidate.workspace_id is not null
              and public.current_user_is_workspace_admin(candidate.workspace_id)
            )
          )
      )
  );
$function$;

create or replace function public.current_user_can_manage_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select auth.uid() is not null and exists (
    select 1
    from public.documents requested
    left join public.documents root on root.id = requested.parent_document_id
    where requested.id = p_document_id
      and exists (
        select 1
        from (values
          (requested.id, requested.owner_id, requested.workspace_id),
          (root.id, root.owner_id, root.workspace_id)
        ) as candidate(id, owner_id, workspace_id)
        where candidate.id is not null
          and (
            candidate.owner_id = auth.uid()
            or (
              candidate.workspace_id is not null
              and public.current_user_is_workspace_admin(candidate.workspace_id)
            )
          )
      )
  );
$function$;

-- Replace all policies on the browser-facing tables so old permissive/public
-- policies cannot survive an idempotent deployment.
do $block$
declare
  target record;
begin
  for target in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'documents',
        'editable_regions',
        'document_comments',
        'document_collaborators',
        'document_versions',
        'document_share_links',
        'users',
        'shared_documents',
        'shared_folders',
        'notifications'
      ])
  loop
    execute format(
      'drop policy %I on %I.%I',
      target.policyname,
      target.schemaname,
      target.tablename
    );
  end loop;
end
$block$;

create policy documents_select on public.documents
  for select to anon, authenticated
  using (public.current_user_can_read_document(id));

create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (
      workspace_id is null
      or public.current_user_can_access_workspace(workspace_id)
    )
  );

create policy documents_update on public.documents
  for update to authenticated
  using (public.current_user_can_manage_document(id))
  with check (
    public.current_user_can_manage_document(id)
    and (
      workspace_id is null
      or public.current_user_can_access_workspace(workspace_id)
    )
  );

create policy documents_delete on public.documents
  for delete to authenticated
  using (public.current_user_can_manage_document(id));

create policy regions_select on public.editable_regions
  for select to anon, authenticated
  using (public.current_user_can_read_document(document_id));

create policy regions_insert on public.editable_regions
  for insert to authenticated
  with check (public.current_user_can_edit_document(document_id));

create policy regions_update on public.editable_regions
  for update to authenticated
  using (public.current_user_can_edit_document(document_id))
  with check (public.current_user_can_edit_document(document_id));

create policy regions_delete on public.editable_regions
  for delete to authenticated
  using (public.current_user_can_edit_document(document_id));

create policy comments_select on public.document_comments
  for select to anon, authenticated
  using (public.current_user_can_read_document(document_id));

create policy comments_insert on public.document_comments
  for insert to anon, authenticated
  with check (
    public.current_user_can_read_document(document_id)
    and (
      user_id = auth.uid()
      or (auth.uid() is null and user_id is null)
    )
  );

create policy comments_update on public.document_comments
  for update to authenticated
  using (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  )
  with check (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  );

create policy comments_delete on public.document_comments
  for delete to authenticated
  using (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  );

create policy collaborators_select on public.document_collaborators
  for select to authenticated
  using (
    user_id = auth.uid()
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.current_user_can_manage_document(document_id)
  );

create policy collaborators_insert on public.document_collaborators
  for insert to authenticated
  with check (public.current_user_can_manage_document(document_id));

create policy collaborators_update on public.document_collaborators
  for update to authenticated
  using (public.current_user_can_manage_document(document_id))
  with check (public.current_user_can_manage_document(document_id));

create policy collaborators_delete on public.document_collaborators
  for delete to authenticated
  using (public.current_user_can_manage_document(document_id));

-- Version rows are append-only for browser roles.
create policy versions_select on public.document_versions
  for select to anon, authenticated
  using (public.current_user_can_read_document(document_id));

create policy versions_insert on public.document_versions
  for insert to authenticated
  with check (
    public.current_user_can_edit_document(document_id)
    and created_by = auth.uid()
  );

-- Share-token rows are never anonymously enumerable. Token resolution is a
-- server-side operation and document managers alone may inspect or mutate rows.
create policy document_share_links_select on public.document_share_links
  for select to authenticated
  using (public.current_user_can_manage_document(document_id));

create policy document_share_links_insert on public.document_share_links
  for insert to authenticated
  with check (
    public.current_user_can_manage_document(document_id)
    and created_by = auth.uid()
  );

create policy document_share_links_update on public.document_share_links
  for update to authenticated
  using (public.current_user_can_manage_document(document_id))
  with check (public.current_user_can_manage_document(document_id));

create policy document_share_links_delete on public.document_share_links
  for delete to authenticated
  using (public.current_user_can_manage_document(document_id));

create policy users_select_self on public.users
  for select to authenticated
  using (id = auth.uid());

create policy users_insert_self on public.users
  for insert to authenticated
  with check (id = auth.uid());

create policy users_update_self on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy shared_documents_self on public.shared_documents
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.current_user_can_read_document(document_id)
  );

create policy shared_folders_self on public.shared_folders
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_select_self on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_self on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy notifications_delete_self on public.notifications
  for delete to authenticated
  using (user_id = auth.uid());

-- Pin the lookup path of every application-owned function. Existing functions
-- use public-qualified or public-local objects, so keeping public first retains
-- compatibility while preventing a caller-controlled search path. Extension
-- member functions are excluded and remain managed by Supabase/Postgres.
do $block$
declare
  target record;
begin
  for target in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (
        select 1
        from pg_depend dependency
        where dependency.classid = 'pg_proc'::regclass
          and dependency.objid = p.oid
          and dependency.deptype = 'e'
      )
      and not exists (
        select 1
        from unnest(coalesce(p.proconfig, '{}')) as settings(setting)
        where setting like 'search_path=%'
      )
  loop
    execute format(
      'alter function %s set search_path = public, pg_temp',
      target.signature
    );
  end loop;
end
$block$;

-- Security-definer functions are private unless explicitly allowlisted. This
-- closes accidental RPC exposure while retaining the functions used by RLS
-- and Realtime authorization.
do $block$
declare
  target record;
begin
  for target in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
  loop
    execute format('revoke all on function %s from public, anon, authenticated', target.signature);
    execute format('grant execute on function %s to service_role', target.signature);
  end loop;
end
$block$;

grant execute on function public.current_user_can_access_workspace(uuid) to authenticated;
grant execute on function public.current_user_is_workspace_admin(uuid) to authenticated;
grant execute on function public.current_user_can_read_document(uuid) to anon, authenticated;
grant execute on function public.current_user_can_edit_document(uuid) to authenticated;
grant execute on function public.current_user_can_manage_document(uuid) to authenticated;

do $block$
begin
  if to_regprocedure('public.can_read_structured_realtime_topic(text)') is not null then
    execute 'grant execute on function public.can_read_structured_realtime_topic(text) to authenticated';
  end if;
  if to_regprocedure('public.can_read_region_yjs_realtime_topic(text)') is not null then
    execute 'grant execute on function public.can_read_region_yjs_realtime_topic(text) to authenticated';
  end if;
end
$block$;

-- Custom-domain middleware needs one non-secret lookup. This RPC replaces the
-- service-role key that was previously embedded in edge middleware.
create or replace function public.resolve_verified_site_slug(p_hostname text)
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select s.slug
  from public.sites s
  where lower(s.custom_domain) = lower(trim(trailing '.' from p_hostname))
    and s.domain_verified_at is not null
    and s.published_at is not null
  limit 1;
$function$;

revoke all on function public.resolve_verified_site_slug(text) from public;
grant execute on function public.resolve_verified_site_slug(text) to anon, authenticated, service_role;

-- Remove object-listing access. The bucket remains public so a known immutable
-- image URL still renders, but PostgREST/Storage clients cannot enumerate all
-- private-document object names.
do $block$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "doc-images public read" on storage.objects';
  end if;
end
$block$;

-- Legacy webhook signing secrets were stored in plaintext and were exposed by
-- the former anonymous table access. They cannot be considered secret again.
-- Revoke those subscriptions and destroy the old signing value; owners must
-- create a new webhook to receive a new, encrypted-at-rest secret.
update public.webhooks
set active = false,
    revoked_at = coalesce(revoked_at, now()),
    signing_secret = 'revoked_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    last_status = 'revoked_by_security_migration'
where signing_secret not like 'v1.%';

-- Metadata-only privileged-change audit trail. Secret values and row payloads
-- are deliberately excluded.
create table if not exists public.security_audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_user_id uuid,
  actor_role text,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  row_identifier text,
  changed_columns text[] not null default '{}',
  request_id text
);

alter table public.security_audit_events enable row level security;
create index if not exists security_audit_events_time_idx
  on public.security_audit_events (occurred_at desc);
create index if not exists security_audit_events_actor_idx
  on public.security_audit_events (actor_user_id, occurred_at desc);
create index if not exists security_audit_events_target_idx
  on public.security_audit_events (table_name, row_identifier, occurred_at desc);

create or replace function public.capture_security_audit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  old_row jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else '{}'::jsonb end;
  new_row jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else '{}'::jsonb end;
  changed text[] := '{}';
  headers jsonb := coalesce(
    nullif(current_setting('request.headers', true), '')::jsonb,
    '{}'::jsonb
  );
begin
  if tg_op = 'INSERT' then
    select coalesce(array_agg(key order by key), '{}') into changed
    from jsonb_object_keys(new_row) as keys(key);
  elsif tg_op = 'UPDATE' then
    select coalesce(array_agg(key order by key), '{}') into changed
    from (
      select key from jsonb_object_keys(old_row || new_row) as keys(key)
      where old_row -> key is distinct from new_row -> key
    ) difference;
  end if;

  insert into public.security_audit_events (
    actor_user_id,
    actor_role,
    action,
    table_name,
    row_identifier,
    changed_columns,
    request_id
  ) values (
    auth.uid(),
    coalesce(auth.role(), current_user),
    tg_op,
    tg_table_name,
    coalesce(
      new_row ->> 'id', old_row ->> 'id',
      new_row ->> 'document_id', old_row ->> 'document_id',
      new_row ->> 'workspace_id', old_row ->> 'workspace_id',
      new_row ->> 'user_id', old_row ->> 'user_id'
    ),
    changed,
    coalesce(headers ->> 'x-request-id', headers ->> 'x-vercel-id')
  );

  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;

create or replace function public.prevent_security_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if session_user <> 'postgres' then
    raise exception 'security audit events are append-only';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$;

drop trigger if exists security_audit_events_immutable on public.security_audit_events;
create trigger security_audit_events_immutable
before update or delete on public.security_audit_events
for each row execute function public.prevent_security_audit_mutation();

do $block$
declare
  table_name text;
  audit_tables constant text[] := array[
    'agent_api_keys',
    'billing_subscriptions',
    'document_collaborators',
    'document_share_links',
    'folder_collaborators',
    'integration_connections',
    'oauth_clients',
    'oauth_grants',
    'oauth_tokens',
    'webhooks',
    'workspace_domains',
    'workspace_members',
    'workspaces'
  ];
begin
  foreach table_name in array audit_tables
  loop
    if to_regclass(format('public.%I', table_name)) is null then
      continue;
    end if;
    execute format('drop trigger if exists security_audit_capture on public.%I', table_name);
    execute format(
      'create trigger security_audit_capture after insert or update or delete on public.%I for each row execute function public.capture_security_audit_event()',
      table_name
    );
  end loop;
end
$block$;

-- Lock down the two new SECURITY DEFINER functions after the earlier generic
-- sweep (they are created later in this migration).
revoke all on function public.capture_security_audit_event() from public, anon, authenticated;
revoke all on function public.prevent_security_audit_mutation() from public, anon, authenticated;
grant execute on function public.capture_security_audit_event() to service_role;
grant execute on function public.prevent_security_audit_mutation() to service_role;

comment on table public.security_audit_events is
  'Append-only, metadata-only audit trail for privileged access, sharing, integration, billing, OAuth, and key-management changes.';

commit;

-- Defense-in-depth for enterprise tenant access.
-- Run after enterprise_workspaces.sql.

create or replace function public.current_user_can_access_workspace(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspaces w
    where w.id = p_workspace_id
      and w.status <> 'suspended'
      and (
        w.owner_id = auth.uid()
        or not (w.require_sso and w.sso_status = 'active')
        or (
          nullif(auth.jwt() ->> 'sso_provider_id', '') is not null
          and auth.jwt() ->> 'sso_provider_id' = w.sso_provider_id
        )
      )
      and (
        w.owner_id = auth.uid()
        or exists (
          select 1
          from public.workspace_members wm
          where wm.workspace_id = w.id
            and wm.status <> 'suspended'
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
  );
$$;

revoke all on function public.current_user_can_access_workspace(uuid) from public;
grant execute on function public.current_user_can_access_workspace(uuid) to anon, authenticated;

create or replace function public.current_user_is_workspace_admin(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    join public.workspaces w on w.id = wm.workspace_id
    where wm.workspace_id = p_workspace_id
      and wm.user_id = auth.uid()
      and wm.status <> 'suspended'
      and w.status <> 'suspended'
      and wm.role in ('owner', 'admin')
      and (
        w.owner_id = auth.uid()
        or not (w.require_sso and w.sso_status = 'active')
        or (
          nullif(auth.jwt() ->> 'sso_provider_id', '') is not null
          and auth.jwt() ->> 'sso_provider_id' = w.sso_provider_id
        )
      )
  );
$$;

revoke all on function public.current_user_is_workspace_admin(uuid) from public;
grant execute on function public.current_user_is_workspace_admin(uuid) to authenticated;

-- Central document predicates keep the RLS policies consistent and avoid
-- policy recursion between documents and document_collaborators.
create or replace function public.current_user_can_read_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.documents d
    where d.id = p_document_id
      and (
        d.visibility in ('public', 'unlisted')
        or d.owner_id = auth.uid()
        or exists (
          select 1
          from public.document_collaborators dc
          where dc.document_id = d.id
            and (
              dc.user_id = auth.uid()
              or (
                dc.user_id is null
                and lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
            )
        )
        or (
          d.workspace_id is not null
          and public.current_user_can_access_workspace(d.workspace_id)
        )
      )
  );
$$;

create or replace function public.current_user_can_edit_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.documents d
    where d.id = p_document_id
      and (
        d.owner_id = auth.uid()
        or exists (
          select 1
          from public.document_collaborators dc
          where dc.document_id = d.id
            and dc.role = 'editor'
            and (
              dc.user_id = auth.uid()
              or (
                dc.user_id is null
                and lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
              )
            )
        )
        or (
          d.workspace_id is not null
          and public.current_user_is_workspace_admin(d.workspace_id)
        )
      )
  );
$$;

create or replace function public.current_user_can_manage_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.documents d
    where d.id = p_document_id
      and (
        d.owner_id = auth.uid()
        or (
          d.workspace_id is not null
          and public.current_user_is_workspace_admin(d.workspace_id)
        )
      )
  );
$$;

revoke all on function public.current_user_can_read_document(uuid) from public;
revoke all on function public.current_user_can_edit_document(uuid) from public;
revoke all on function public.current_user_can_manage_document(uuid) from public;
grant execute on function public.current_user_can_read_document(uuid) to anon, authenticated;
grant execute on function public.current_user_can_edit_document(uuid) to authenticated;
grant execute on function public.current_user_can_manage_document(uuid) to authenticated;

-- Folders are intentionally server-only today. RLS with no browser policies
-- prevents an anon-key client from enumerating or mutating them while the
-- service-role server actions continue to work.
alter table public.folders enable row level security;
alter table public.folder_collaborators enable row level security;

-- Collaborator email addresses must never be globally enumerable.
drop policy if exists collaborators_select on public.document_collaborators;
create policy collaborators_select on public.document_collaborators
  for select
  using (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  );

drop policy if exists collaborators_insert on public.document_collaborators;
create policy collaborators_insert on public.document_collaborators
  for insert
  with check (public.current_user_can_manage_document(document_id));

drop policy if exists collaborators_update on public.document_collaborators;
create policy collaborators_update on public.document_collaborators
  for update
  using (public.current_user_can_manage_document(document_id))
  with check (public.current_user_can_manage_document(document_id));

drop policy if exists collaborators_delete on public.document_collaborators;
create policy collaborators_delete on public.document_collaborators
  for delete
  using (public.current_user_can_manage_document(document_id));

-- A user may only attach their newly-created document to a workspace they can
-- actually access. This closes client-supplied workspace_id injection.
drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert
  with check (
    owner_id = auth.uid()
    and (
      workspace_id is null
      or public.current_user_can_access_workspace(workspace_id)
    )
  );

-- Workspace documents are readable to authenticated workspace members at the
-- database layer as well as through the server authorization resolver.
drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select
  using (public.current_user_can_read_document(id));

drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents
  for update
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and (
      workspace_id is null
      or public.current_user_can_access_workspace(workspace_id)
    )
  );

drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents
  for delete
  using (owner_id = auth.uid());

drop policy if exists regions_select on public.editable_regions;
create policy regions_select on public.editable_regions
  for select
  using (public.current_user_can_read_document(document_id));

drop policy if exists regions_insert on public.editable_regions;
create policy regions_insert on public.editable_regions
  for insert
  with check (public.current_user_can_edit_document(document_id));

drop policy if exists regions_update on public.editable_regions;
create policy regions_update on public.editable_regions
  for update
  using (public.current_user_can_edit_document(document_id))
  with check (public.current_user_can_edit_document(document_id));

drop policy if exists regions_delete on public.editable_regions;
create policy regions_delete on public.editable_regions
  for delete
  using (public.current_user_can_edit_document(document_id));

drop policy if exists comments_select on public.document_comments;
create policy comments_select on public.document_comments
  for select
  using (public.current_user_can_read_document(document_id));

drop policy if exists comments_insert on public.document_comments;
create policy comments_insert on public.document_comments
  for insert
  with check (
    public.current_user_can_read_document(document_id)
    and (
      user_id = auth.uid()
      or (auth.uid() is null and user_id is null)
    )
  );

drop policy if exists comments_update on public.document_comments;
create policy comments_update on public.document_comments
  for update
  using (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  )
  with check (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  );

drop policy if exists comments_delete on public.document_comments;
create policy comments_delete on public.document_comments
  for delete
  using (
    user_id = auth.uid()
    or public.current_user_can_manage_document(document_id)
  );

comment on function public.current_user_can_access_workspace(uuid) is
  'RLS-safe tenant membership predicate including explicit membership, verified-domain auto-join, suspension, and active SSO enforcement.';
comment on function public.current_user_can_read_document(uuid) is
  'RLS-safe document read predicate for owners, named collaborators, workspace members, and intentional link/public visibility.';

-- Run this after documents_tabs.sql + structured_documents.sql.
-- It upgrades the private Supabase Broadcast policy so a collaborator invited
-- to the root document receives realtime Yjs updates on every structured tab.

create or replace function public.can_read_structured_realtime_topic(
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
    join public.documents root_document
      on root_document.id = coalesce(d.parent_document_id, d.id)
    where requested_topic = 'structured:' || d.id::text
      and d.editor_engine = 'structured'
      and (
        d.owner_id = auth.uid()
        or root_document.owner_id = auth.uid()
        or exists (
          select 1
          from public.document_collaborators dc
          where dc.document_id in (d.id, root_document.id)
            and (
              dc.user_id = auth.uid()
              or lower(dc.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
            )
        )
      )
  );
$$;

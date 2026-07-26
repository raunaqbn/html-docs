-- Structured blank-document engine.
--
-- Existing and imported documents remain on the region engine. A structured
-- document stores durable Yjs updates in Supabase/Postgres, uses Supabase
-- Realtime Broadcast for low-latency fan-out, and keeps a searchable
-- projection here for publishing, recovery and exports.
--
-- Idempotent: safe to run more than once.

alter table public.documents
  add column if not exists editor_engine text not null default 'regions';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'documents_editor_engine_check'
      and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_editor_engine_check
      check (editor_engine in ('regions', 'structured'));
  end if;
end
$$;

comment on column public.documents.editor_engine is
  'Editing architecture: regions for imported/legacy documents; structured for Supabase/Yjs-backed blank documents.';

create table if not exists public.structured_document_projections (
  document_id uuid primary key references public.documents(id) on delete cascade,
  schema_version integer not null,
  content jsonb not null,
  theme jsonb not null default '{}'::jsonb,
  compiled_html text not null default '',
  plain_text text not null default '',
  room_id text not null unique,
  yjs_state text,
  yjs_updated_at timestamptz,
  -- Kept while existing deployments/rows migrate away from Liveblocks.
  liveblocks_updated_at timestamptz,
  projected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_vector tsvector generated always as
    (to_tsvector('english', coalesce(plain_text, ''))) stored
);

create index if not exists structured_document_projections_search_idx
  on public.structured_document_projections using gin (search_vector);

create index if not exists structured_document_projections_projected_idx
  on public.structured_document_projections (projected_at desc);

comment on table public.structured_document_projections is
  'Durable searchable and publishable projection of Supabase/Yjs structured documents.';

alter table public.structured_document_projections
  add column if not exists yjs_state text;

alter table public.structured_document_projections
  add column if not exists yjs_updated_at timestamptz;

comment on column public.structured_document_projections.yjs_state is
  'Base64-encoded latest merged Yjs snapshot. Durable updates also remain append-only in structured_document_updates for recovery and idempotency.';

comment on column public.structured_document_projections.yjs_updated_at is
  'Timestamp of the newest Supabase-persisted Yjs update included in the projection.';

create table if not exists public.structured_document_updates (
  id bigint generated always as identity primary key,
  document_id uuid not null references public.documents(id) on delete cascade,
  update_base64 text not null,
  update_hash text not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (document_id, update_hash)
);

create index if not exists structured_document_updates_document_idx
  on public.structured_document_updates (document_id, id);

comment on table public.structured_document_updates is
  'Append-only durable Yjs updates. Writes go through the authorized application endpoint; Supabase Broadcast fans committed updates out to peers.';

-- Clients never read or write the update log directly. The service-role API
-- validates HTML Docs permissions and returns a merged Yjs state.
alter table public.structured_document_updates enable row level security;

-- A committed update is the broadcast source. That ordering prevents peers
-- from seeing an edit that failed to persist.
create or replace function public.broadcast_structured_document_update()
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
      'created_at', new.created_at
    ),
    'yjs-update',
    'structured:' || new.document_id::text,
    true
  );
  return new;
end;
$$;

drop trigger if exists structured_document_update_broadcast
  on public.structured_document_updates;

create trigger structured_document_update_broadcast
after insert on public.structured_document_updates
for each row execute function public.broadcast_structured_document_update();

-- Realtime private-channel authorization. Owners and explicit collaborators
-- get low-latency broadcasts. Other page-level access paths still work through
-- the authorized state endpoint and its reconnect polling fallback.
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
    where requested_topic = 'structured:' || d.id::text
      and d.editor_engine = 'structured'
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
      and policyname = 'structured document broadcasts are private'
  ) then
    execute $policy$
      create policy "structured document broadcasts are private"
        on realtime.messages
        for select
        to authenticated
        using (
          public.can_read_structured_realtime_topic(realtime.topic())
        )
    $policy$;
  end if;
end
$$;

create table if not exists public.structured_transaction_proposals (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  tool_call_id text,
  created_by uuid references auth.users(id) on delete set null,
  model text,
  prompt_reference text,
  explanation text not null default '',
  scope jsonb not null default '{}'::jsonb,
  target_checks jsonb not null default '[]'::jsonb,
  commands jsonb not null default '[]'::jsonb,
  preview jsonb,
  accepted_command_indexes jsonb,
  status text not null default 'pending'
    check (status in (
      'pending',
      'accepted',
      'partially_accepted',
      'rejected',
      'conflicted'
    )),
  resolution jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists structured_transaction_proposals_document_idx
  on public.structured_transaction_proposals (document_id, created_at desc);

create unique index if not exists structured_transaction_proposals_tool_call_idx
  on public.structured_transaction_proposals (document_id, tool_call_id);

comment on table public.structured_transaction_proposals is
  'Auditable semantic AI proposals. Models can propose commands but never receive a direct structured-document write path.';

create table if not exists public.structured_editor_events (
  id bigint generated always as identity primary key,
  document_id uuid references public.documents(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists structured_editor_events_type_time_idx
  on public.structured_editor_events (event_type, created_at desc);

create index if not exists structured_editor_events_document_time_idx
  on public.structured_editor_events (document_id, created_at desc);

comment on table public.structured_editor_events is
  'Pilot health metrics: readiness, sync/projection/compiler failures, proposal conflicts, undo failures, and lost-input reports.';

alter table public.document_comments
  add column if not exists structured_anchor jsonb;

alter table public.document_comments
  add column if not exists structured_node_id text;

comment on column public.document_comments.structured_anchor is
  'Non-exported ProseMirror range anchor metadata for a structured document. Null for region documents.';

comment on column public.document_comments.structured_node_id is
  'Stable structured block ID containing the comment anchor. Null for region documents.';

-- Highlights were introduced by a separate optional migration. Structured
-- documents use them as first-class range annotations, so install the base
-- table here when that migration has not already run.
create table if not exists public.highlights (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  region_key text not null,
  selected_text text not null,
  anchor_offset integer,
  color text not null default 'yellow',
  user_id uuid,
  user_name text,
  created_at timestamptz not null default now()
);

create index if not exists highlights_doc_idx
  on public.highlights (document_id);

alter table public.highlights
  add column if not exists structured_anchor jsonb;

alter table public.highlights
  add column if not exists structured_node_id text;

comment on column public.highlights.structured_anchor is
  'Non-exported ProseMirror range anchor metadata for a structured document. Null for region documents.';

comment on column public.highlights.structured_node_id is
  'Stable structured block ID containing this highlight. Null for region documents.';

alter table public.document_versions
  add column if not exists editor_engine text not null default 'regions';

comment on column public.document_versions.editor_engine is
  'Discriminator for snapshot: regions snapshots contain shell+regions; structured snapshots contain schema_version+content+theme.';

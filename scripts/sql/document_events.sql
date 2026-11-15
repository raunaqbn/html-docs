-- Append-only activity log for a document.
--
-- Why: an agent (or a human) collaborating through the v1 API has no way
-- to learn that the other side acted — a reply was posted, a thread
-- resolved, the content edited. `document_events` is the single event
-- log that powers both the activity feed (GET /api/v1/docs/:id/activity)
-- and webhook delivery.
--
-- It is populated by TRIGGERS, not application code, so it captures
-- in-app human activity and API agent activity uniformly and completely —
-- there is no write path that can forget to log.
--
-- Event types:
--   comment.created / comment.updated / comment.deleted
--   comment.resolved / comment.unresolved
--   version.created
--   document.updated   (content changed; actorless — a trigger can't know
--                        the caller)
--
-- Idempotent: safe to re-run.

create table if not exists document_events (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents (id) on delete cascade,
  type        text not null,
  -- 'human' | 'agent' | null (null for actorless events like document.updated)
  actor_type  text,
  actor_name  text,
  -- The comment / version this event is about; null for document.updated.
  target_id   uuid,
  summary     text,
  payload     jsonb,
  created_at  timestamptz not null default now()
);

-- Activity-feed query: "events for this doc, newest first".
create index if not exists document_events_doc_idx
  on document_events (document_id, created_at desc);
-- Webhook fan-out sweep scans by time.
create index if not exists document_events_created_idx
  on document_events (created_at);

comment on table document_events is
  'Append-only activity log. Trigger-populated. Powers the activity feed and webhooks.';

-- ----------------------------------------------------------------------
-- Trigger functions. Each does a single INSERT and nothing that can
-- raise, so a trigger can never roll back the write that fired it.
--
-- author_type / agent_name / name are columns added by later migrations;
-- the functions read them via `to_jsonb(NEW)->>'col'` so they keep working
-- even on a database where those migrations haven't been applied. A direct
-- `NEW.name` would raise there and roll back the write that fired it.
--
-- All three are SECURITY DEFINER. soc2_security_hardening.sql enables RLS
-- on every table in `public`, and this one deliberately has no policy — it
-- is server-only, and letting a browser role INSERT here would let it forge
-- audit events. But the writer IS the browser role: these triggers fire
-- inside the transaction of whatever wrote document_comments / documents /
-- document_versions, and a plain (INVOKER) trigger function runs with the
-- caller's privileges. Under RLS that made the trigger's INSERT fail with
--   new row violates row-level security policy for table "document_events"
-- which rolled back the write that fired it — most visibly, posting a
-- comment. Running as the owner keeps the log complete without opening the
-- table to anon/authenticated. search_path is pinned and every object is
-- schema-qualified so a definer function can't be object-shadowed.
-- ----------------------------------------------------------------------

create or replace function document_events_on_comment()
returns trigger language plpgsql
security definer
set search_path = ''
as $$
declare
  ev_type text;
  a_type  text;
  a_name  text;
  rec     record;
begin
  if tg_op = 'INSERT' then
    ev_type := 'comment.created';
  elsif tg_op = 'DELETE' then
    ev_type := 'comment.deleted';
  else -- UPDATE
    if new.resolved is distinct from old.resolved then
      ev_type := case when new.resolved then 'comment.resolved'
                      else 'comment.unresolved' end;
    elsif new.content is distinct from old.content then
      ev_type := 'comment.updated';
    else
      return null; -- nothing event-worthy changed
    end if;
  end if;

  if tg_op = 'DELETE' then rec := old; else rec := new; end if;

  -- A comment delete that is the cascade from deleting its document has no
  -- document left to log against: the INSERT below would violate the
  -- document_events FK and roll the document delete back.
  if tg_op = 'DELETE' and not exists (
    select 1 from public.documents where id = rec.document_id
  ) then
    return null;
  end if;

  a_type := coalesce(to_jsonb(rec)->>'author_type', 'human');
  a_name := coalesce(to_jsonb(rec)->>'agent_name', rec.user_name, 'Someone');

  insert into public.document_events
    (document_id, type, actor_type, actor_name, target_id, summary, payload)
  values (
    rec.document_id, ev_type, a_type, a_name, rec.id,
    a_name || ' ' || case ev_type
      when 'comment.created'    then 'left a comment'
      when 'comment.updated'    then 'edited a comment'
      when 'comment.deleted'    then 'deleted a comment'
      when 'comment.resolved'   then 'resolved a comment'
      when 'comment.unresolved' then 'reopened a comment'
    end,
    jsonb_build_object(
      'region_key', rec.region_key,
      'parent_id',  rec.parent_id,
      'resolved',   rec.resolved,
      'content',    rec.content
    )
  );
  return null;
end;
$$;

create or replace function document_events_on_version()
returns trigger language plpgsql
security definer
set search_path = ''
as $$
declare
  a_name text;
begin
  a_name := nullif(coalesce(to_jsonb(new)->>'agent_name', ''), '');
  insert into public.document_events
    (document_id, type, actor_type, actor_name, target_id, summary, payload)
  values (
    new.document_id, 'version.created',
    coalesce(to_jsonb(new)->>'author_type', 'human'),
    a_name, new.id,
    'Version ' || new.version_number || ' captured',
    -- `name` is a migration-added column; read it via to_jsonb so this
    -- trigger never raises (which would roll back the version INSERT) on
    -- a database where document_versions_name.sql hasn't been applied.
    jsonb_build_object(
      'version_number', new.version_number,
      'name', to_jsonb(new)->>'name'
    )
  );
  return null;
end;
$$;

create or replace function document_events_on_document()
returns trigger language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Region edits and full replaces both bump documents.updated_at, so this
  -- one trigger catches every content change. Fire only when it moved.
  if new.updated_at is distinct from old.updated_at then
    insert into public.document_events
      (document_id, type, actor_type, actor_name, target_id, summary, payload)
    values (
      new.id, 'document.updated', null, null, null,
      'Document content changed',
      jsonb_build_object('title', new.title)
    );
  end if;
  return null;
end;
$$;

-- Triggers (drop-then-create keeps this idempotent).
drop trigger if exists trg_document_events_comment on document_comments;
create trigger trg_document_events_comment
  after insert or update or delete on document_comments
  for each row execute function document_events_on_comment();

drop trigger if exists trg_document_events_version on document_versions;
create trigger trg_document_events_version
  after insert on document_versions
  for each row execute function document_events_on_version();

drop trigger if exists trg_document_events_document on documents;
create trigger trg_document_events_document
  after update on documents
  for each row execute function document_events_on_document();

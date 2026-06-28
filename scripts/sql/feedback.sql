-- In-app feedback / bug reports. The html-docs analogue of meta_docs'
-- @nest/bugs nub: a lightweight "Report a bug / send feedback" capture.
--
-- Anyone (signed in or anonymous) can submit; submissions are reviewed
-- in the admin console. `kind` separates bug reports from general
-- feedback. `document_id` / `path` give the context the report was filed
-- from. `user_id` is null for anonymous submissions.
--
-- Idempotent: safe to re-run.

create table if not exists feedback (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'bug',           -- 'bug' | 'idea' | 'other'
  message     text not null,
  document_id uuid references documents (id) on delete set null,
  path        text,
  user_id     uuid,
  user_email  text,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create index if not exists feedback_created_idx
  on feedback (created_at desc);

comment on table feedback is
  'In-app bug reports / feedback. Reviewed in the admin console.';

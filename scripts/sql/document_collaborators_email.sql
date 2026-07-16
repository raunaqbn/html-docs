-- Bring document_collaborators in line with the email-invite model the
-- app has been coded against (the live table predated it, so EVERY
-- invite failed: no email/invited_by columns, user_id NOT NULL, and a
-- role check that rejects 'commenter').
--
-- After this migration:
--   • invites are keyed by email; user_id links the row to an account
--     when one exists (set at invite time, or by the auth-callback
--     linker on the invitee's next login)
--   • roles: viewer | commenter | editor | admin
--
-- Idempotent; safe to re-run.

alter table document_collaborators add column if not exists email text;
alter table document_collaborators add column if not exists invited_by uuid;
alter table document_collaborators alter column user_id drop not null;

-- The live table carries a legacy check named `valid_role` (viewer/
-- editor/owner) that rejects 'commenter' — the actual cause of every
-- "Failed to add collaborator" on invites with the default Comment role.
alter table document_collaborators drop constraint if exists valid_role;
alter table document_collaborators drop constraint if exists document_collaborators_role_check;
alter table document_collaborators add constraint document_collaborators_role_check
  check (role = any (array['viewer'::text, 'commenter'::text, 'editor'::text, 'admin'::text, 'owner'::text]));

-- One invite per email per doc (email-less legacy rows unaffected).
create unique index if not exists document_collaborators_doc_email_key
  on document_collaborators (document_id, email)
  where email is not null;

-- Look up unlinked invites by email at login time.
create index if not exists document_collaborators_email_idx
  on document_collaborators (email)
  where user_id is null;

-- Backfill emails onto legacy user_id-only rows so they render in the
-- share dialog's collaborator list.
update document_collaborators dc
set email = u.email
from users u
where u.id = dc.user_id
  and dc.email is null;

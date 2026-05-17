-- Short share links. The existing share link for an unlisted doc is
--   /d/<uuid>?token=<8-char share_token>
-- which is long and ugly to paste into Slack / iMessage. A `share_code`
-- is a single short, unguessable code that stands in for BOTH the doc
-- id and the token, so the doc is reachable at the much cleaner
--   /s/<share_code>
--
-- The code itself IS the secret (same role as share_token), so it keeps
-- the unlisted access model intact: knowing the code == having the link.
-- Private docs are still gated at the /s/<code> route regardless of code.
--
-- The old /d/<uuid>?token=... links keep working unchanged — share_code
-- is purely additive.
--
-- Idempotent: safe to re-run.

alter table documents
  add column if not exists share_code text;

-- Unique only across non-null codes (most docs never get one).
create unique index if not exists documents_share_code_key
  on documents (share_code)
  where share_code is not null;

comment on column documents.share_code is
  'Short, unguessable code for the clean share link at /s/<share_code>. Stands in for the doc id + share_token pair. The code itself is the secret (knowing it grants the same access as the /d/<id>?token=... link). Null until the owner opens the share dialog on a non-private doc. Private docs are still gated at the route level.';

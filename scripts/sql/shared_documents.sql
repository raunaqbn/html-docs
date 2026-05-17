-- "Shared with me" — when a signed-in user opens someone else's share
-- link (the long /d/<id>?token=... link or the short /s/<share_code>
-- one), we record one row here so the document turns up in a "Shared
-- with me" section on their /documents dashboard.
--
-- This is a convenience index, NOT an access grant. The share link /
-- code is still the only thing that authorizes viewing — a row here
-- just means "this user has opened this shared doc before", so we can
-- list it again and rebuild a working link from the doc's current
-- share_code / share_token. If the owner revokes sharing (flips the doc
-- private, clears the token), the doc is filtered back out of the list.
--
-- One row per (user, document); re-opening the link bumps last_opened_at.
--
-- Idempotent: safe to re-run.

create table if not exists shared_documents (
  user_id         uuid not null references auth.users (id) on delete cascade,
  document_id     uuid not null references documents (id) on delete cascade,
  -- How the link was opened: 'code' = /s/<share_code>, 'link' =
  -- /d/<id>?token=... — purely informational.
  access_method   text not null default 'link',
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  primary key (user_id, document_id)
);

-- Dashboard query: "every doc shared with me, most-recently-opened first".
create index if not exists shared_documents_user_idx
  on shared_documents (user_id, last_opened_at desc);

comment on table shared_documents is
  'Per-user list of documents the user has opened via someone else''s share link. Powers the "Shared with me" section on the dashboard. Not an access grant — the share link / code still authorizes viewing.';

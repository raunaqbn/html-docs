-- Device login for the desktop app (browser-approval flow).
--
-- Why: the desktop sync used to authenticate with a pasted agent API key
-- (`hdk_…`), which made every synced doc's history read like an "Agent" /
-- guest touched it. A device session is a login-derived credential: the
-- desktop opens the browser, the signed-in user clicks Approve, and the
-- desktop receives a long-lived `hds_…` token bound to that user. The v1
-- API resolves it with a USER persona — versions, comments, and activity
-- are attributed to the real account, not an agent name.
--
-- Two tables:
--
--   device_login_requests — short-lived handshake rows. The desktop holds
--   a secret device code (stored hashed); the browser approval page is
--   addressed by a separate, non-secret approval code. Approving binds
--   the row to the approving user; the desktop's next poll claims it and
--   mints the session. Rows expire after 10 minutes and are single-use.
--
--   device_sessions — the long-lived credential store. Only a SHA-256
--   hash of the `hds_…` token is stored; the plaintext exists once, in
--   the poll response that hands it to the desktop. `revoked_at` is a
--   soft delete so a device can be signed out from Settings → Devices.
--
-- Tables are server-only behind RLS; access is gated in the route / server-
-- action layer (app/api/v1/auth/device/*, lib/actions/device-sessions.ts).
--
-- Idempotent: safe to re-run.

create table if not exists device_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- First chars of the plaintext token — safe to show in the UI.
  token_prefix text not null,
  -- SHA-256 hex of the full plaintext token. The only stored form.
  token_hash   text not null,
  -- Human-readable device label, e.g. "MacBook Pro — HTML-Docs Desktop".
  device_name  text not null default 'Desktop',
  last_used_at timestamptz,
  -- NULL = active; non-null = signed out / revoked (soft delete).
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);

-- Auth lookup is by token_hash; unique keeps the resolver O(1).
create unique index if not exists device_sessions_hash_idx
  on device_sessions (token_hash);

-- Settings query: "my devices, newest first".
create index if not exists device_sessions_user_idx
  on device_sessions (user_id, created_at desc);

comment on table device_sessions is
  'Login-derived credentials for the desktop app. Stores only a SHA-256 hash of the hds_ token. The v1 API resolves these with a user persona (attribution = the real account).';

create table if not exists device_login_requests (
  id               uuid primary key default gen_random_uuid(),
  -- SHA-256 hex of the secret code the desktop polls with. Never plaintext.
  device_code_hash text not null,
  -- Non-secret code embedded in the browser approval URL. Approving still
  -- requires a signed-in session + an explicit click.
  approval_code    text not null,
  device_name      text not null default 'Desktop',
  -- pending → approved (browser) → claimed (desktop poll), or denied.
  status           text not null default 'pending'
                   check (status in ('pending', 'approved', 'denied', 'claimed')),
  -- The approving user; null until approved.
  user_id          uuid references auth.users (id) on delete cascade,
  approved_at      timestamptz,
  expires_at       timestamptz not null default now() + interval '10 minutes',
  created_at       timestamptz not null default now()
);

create unique index if not exists device_login_requests_device_code_idx
  on device_login_requests (device_code_hash);

create unique index if not exists device_login_requests_approval_code_idx
  on device_login_requests (approval_code);

comment on table device_login_requests is
  'Short-lived browser-approval handshakes for desktop device login. Single-use, 10-minute expiry.';

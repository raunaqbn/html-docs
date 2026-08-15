-- Account-level API keys for AI agents (Claude Code, Codex, etc.).
--
-- Why: the v1 collaboration API supports two auth modes. Per-doc share
-- tokens let an agent act on a single doc it was handed a link to.
-- Agent API keys are the broader model — a key is bound to a user
-- account, and the agent authenticates AS that user, so it can read,
-- comment on, and edit every doc that user owns (or collaborates on).
--
-- Only a SHA-256 hash of the key is stored — never the plaintext. The
-- plaintext (`hdk_` + 32 hex chars) is shown to the user exactly once,
-- at creation time. `key_prefix` is the first 8 chars of the plaintext
-- and IS safe to display — it lets the dashboard show "hdk_ab12cd34…"
-- so a user can tell their keys apart without revealing the secret.
--
-- `revoked_at` is a soft delete: a revoked key stops authenticating but
-- the row survives so attribution on past comments/versions still
-- resolves and an audit trail is kept.
--
-- `agent_name` is the default display name attributed to actions made
-- with this key (e.g. "Claude Code"); a request may override it per
-- call with the x-agent-name header.
--
-- This table is server-only behind RLS. Access is additionally gated in the
-- server-action / route layer (lib/actions/agent-keys.ts, app/api/v1/_auth.ts).
--
-- Idempotent: safe to re-run.

create table if not exists agent_api_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  -- Human-chosen label for the key, e.g. "Claude Code – laptop".
  name         text not null,
  -- First 8 chars of the plaintext key — safe to show in the UI.
  key_prefix   text not null,
  -- SHA-256 hex of the full plaintext key. The only stored form.
  key_hash     text not null,
  -- Default attribution name for actions made with this key.
  agent_name   text not null default 'Agent',
  last_used_at timestamptz,
  -- NULL = active; non-null = revoked (soft delete).
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);

alter table agent_api_keys enable row level security;

-- Auth lookup is by key_hash; unique guards against the (vanishingly
-- unlikely) collision and keeps the resolver lookup O(1).
create unique index if not exists agent_api_keys_hash_idx
  on agent_api_keys (key_hash);

-- Dashboard query: "my keys, newest first".
create index if not exists agent_api_keys_user_idx
  on agent_api_keys (user_id, created_at desc);

comment on table agent_api_keys is
  'Account-level API keys for AI agents. Stores only a SHA-256 hash of the key. Powers agent-key auth on the v1 collaboration API.';

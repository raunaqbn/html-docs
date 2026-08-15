-- Outbound webhooks for the v1 collaboration API.
--
-- A webhook subscribes a callback URL to a document's events
-- (see document_events.sql). On a new event the cron route
-- /api/cron/webhook-deliveries fans events out to matching webhooks and
-- POSTs a signed payload, retrying failures with exponential backoff.
--
-- Scope:
--   document_id NOT NULL → watches that one document.
--   document_id NULL     → account-wide; watches every doc user_id owns
--                          (only an agent key can register one of these).
--
-- `signing_secret` is kept server-side so deliveries can be HMAC-signed;
-- it is also shown to the registrant once, at creation, for verification.
--
-- Idempotent: safe to re-run.

create table if not exists webhooks (
  id                uuid primary key default gen_random_uuid(),
  -- Owner. Null when registered with an anonymous doc's share token.
  user_id           uuid references auth.users (id) on delete cascade,
  -- Null = account-wide (every doc user_id owns).
  document_id       uuid references documents (id) on delete cascade,
  url               text not null,
  -- AES-256-GCM encrypted HMAC secret for signing deliveries. The plaintext
  -- (`whsec_` + 32 hex) is returned once at creation and never stored.
  signing_secret    text not null,
  -- Event types to deliver; null / empty = all types.
  event_types       text[],
  description       text,
  active            boolean not null default true,
  revoked_at        timestamptz,
  -- Fan-out watermark: events at/after this have not yet been queued.
  -- Initialized to now() so a new webhook only fires for future events.
  last_event_cursor timestamptz not null default now(),
  last_delivery_at  timestamptz,
  last_status       text,
  created_at        timestamptz not null default now()
);

create index if not exists webhooks_active_idx
  on webhooks (active, last_event_cursor);
create index if not exists webhooks_user_idx
  on webhooks (user_id, created_at desc);
create index if not exists webhooks_document_idx
  on webhooks (document_id, created_at desc);

comment on table webhooks is
  'Outbound webhook subscriptions for the v1 collaboration API.';

-- One delivery attempt-record per (webhook, event). The unique constraint
-- makes fan-out idempotent — re-running it never double-queues an event.
create table if not exists webhook_deliveries (
  id              uuid primary key default gen_random_uuid(),
  webhook_id      uuid not null references webhooks (id) on delete cascade,
  event_id        uuid not null references document_events (id) on delete cascade,
  -- 'pending' | 'delivered' | 'failed'
  status          text not null default 'pending',
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_attempt_at timestamptz,
  response_status int,
  error           text,
  created_at      timestamptz not null default now(),
  unique (webhook_id, event_id)
);

-- Delivery sweep: "pending rows whose backoff has elapsed".
create index if not exists webhook_deliveries_pending_idx
  on webhook_deliveries (status, next_attempt_at);

comment on table webhook_deliveries is
  'Per (webhook, event) delivery record with retry/backoff state.';

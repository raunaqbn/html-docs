-- Meeting-note integrations and idempotent document provenance.
-- Safe to re-run. New tables are service-role only; server routes perform
-- explicit per-user authorization before touching them.

create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('granola', 'zoom')),
  external_account_id text not null default 'default',
  external_account_email text,
  access_token_encrypted text not null,
  refresh_token_encrypted text,
  token_expires_at timestamptz,
  scopes text[] not null default '{}',
  cursor text,
  metadata jsonb not null default '{}'::jsonb,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, external_account_id)
);

create index if not exists integration_connections_provider_idx
  on public.integration_connections (provider, revoked_at, updated_at);

create table if not exists public.document_sources (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('granola', 'zoom', 'manual', 'mcp')),
  external_id text not null,
  source_url text,
  occurred_at timestamptz,
  title text not null,
  summary_markdown text,
  transcript text,
  payload_hash text not null,
  metadata jsonb not null default '{}'::jsonb,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider, external_id)
);

create index if not exists document_sources_document_idx
  on public.document_sources (document_id);
create index if not exists document_sources_sync_idx
  on public.document_sources (user_id, provider, last_synced_at desc);

create table if not exists public.integration_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('granola', 'zoom')),
  external_event_id text not null,
  event_type text not null,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'failed')),
  document_id uuid references public.documents (id) on delete set null,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, external_event_id)
);

alter table public.integration_connections enable row level security;
alter table public.document_sources enable row level security;
alter table public.integration_webhook_events enable row level security;

comment on table public.integration_connections is
  'Encrypted credentials and sync cursors for Granola and Zoom connections.';
comment on table public.document_sources is
  'Idempotent provenance linking an external meeting note to one private HTML Doc.';
comment on table public.integration_webhook_events is
  'Webhook deduplication and operational audit records.';

-- First-party OAuth 2.1 server for remote MCP clients. Clients and all token
-- material are server-only. Authorization codes/access/refresh tokens are
-- stored as SHA-256 hashes, never plaintext.
create table if not exists public.oauth_clients (
  client_id text primary key,
  client_name text not null,
  client_uri text,
  logo_uri text,
  redirect_uris text[] not null,
  grant_types text[] not null default array['authorization_code','refresh_token'],
  response_types text[] not null default array['code'],
  token_endpoint_auth_method text not null default 'none'
    check (token_endpoint_auth_method = 'none'),
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  scope text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create table if not exists public.oauth_authorization_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  resource text not null,
  scope text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_tokens (
  id uuid primary key default gen_random_uuid(),
  access_token_hash text not null unique,
  refresh_token_hash text not null unique,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null references public.oauth_clients (client_id) on delete cascade,
  resource text not null,
  scope text not null,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists oauth_tokens_user_idx
  on public.oauth_tokens (user_id, revoked_at, created_at desc);
create index if not exists oauth_codes_expiry_idx
  on public.oauth_authorization_codes (expires_at) where used_at is null;

alter table public.oauth_clients enable row level security;
alter table public.oauth_grants enable row level security;
alter table public.oauth_authorization_codes enable row level security;
alter table public.oauth_tokens enable row level security;

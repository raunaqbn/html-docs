-- Stripe subscription state, one row per user (satellite table on
-- auth.users — public.users has no in-repo DDL and drifts).
--
-- No row = Free plan. Rows are created lazily the first time a user
-- starts a checkout, and kept in sync by /api/billing/webhook, which
-- always re-reads the subscription from the Stripe API before writing
-- (replayed / out-of-order events converge on current truth).
--
-- Idempotent: safe to re-run.

create table if not exists billing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text,
  stripe_price_id text,
  plan text not null default 'free',        -- 'free' | 'starter' | 'pro' | 'business'
  status text not null default 'none',      -- raw Stripe subscription status
  billing_interval text,                    -- 'month' | 'year'
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  last_stripe_event_at timestamptz,         -- guards against out-of-order webhook writes
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists billing_subscriptions_user_id_idx
  on billing_subscriptions(user_id);
create unique index if not exists billing_subscriptions_customer_idx
  on billing_subscriptions(stripe_customer_id);
create index if not exists billing_subscriptions_subscription_idx
  on billing_subscriptions(stripe_subscription_id);

comment on table billing_subscriptions is
  'Stripe subscription state per user. Absence of a row means the Free plan. Synced by app/api/billing/webhook.';

-- Append-only AI-credit ledger. One row per AI action, flat cost per
-- feature (see CREDIT_COSTS in lib/billing/plans.ts).
--
-- "Used this period" is a summed range scan on (user_id, created_at):
-- paid plans sum from billing_subscriptions.current_period_start (the
-- Stripe period rolls it forward on invoice.paid — no reset job); the
-- Free plan sums all-time against its one-time grant.
--
-- Idempotent: safe to re-run.

create table if not exists ai_usage_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,        -- 'chat' | 'generate' | 'beautify' | 'comment_ai'
  credits int not null,
  document_id uuid,             -- best-effort attribution, no FK (docs are deletable)
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_events_user_created_idx
  on ai_usage_events(user_id, created_at desc);

comment on table ai_usage_events is
  'AI credit debits, append-only. Summed per billing window to enforce plan credit allowances; doubles as usage analytics.';

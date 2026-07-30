-- Merge the retired Business tier into Pro without interrupting existing
-- Stripe subscriptions or workspace access.

update public.billing_subscriptions
set plan = 'pro', updated_at = now()
where plan = 'business';

alter table public.workspaces
  drop constraint if exists workspaces_subscription_tier_check;

update public.workspaces
set subscription_tier = 'pro', updated_at = now()
where subscription_tier = 'business';

alter table public.workspaces
  alter column subscription_tier set default 'pro';

alter table public.workspaces
  add constraint workspaces_subscription_tier_check
  check (subscription_tier in ('pro', 'enterprise'));

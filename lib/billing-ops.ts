/**
 * Billing entitlements, usage counting, and Stripe subscription sync.
 *
 * A plain module — NOT 'use server'. Every function takes the admin
 * client as its first parameter and runs only after the caller (server
 * action or API route) has authenticated the user.
 *
 * Failure philosophy: billing tables are migrated manually, so every
 * read fails OPEN to free-plan defaults (or to "allowed" for the
 * grandfather check) with a loud console.error — a missed migration
 * degrades to "no billing", never to an outage.
 *
 * Grandfathering: accounts created before BILLING_ENFORCEMENT_START
 * are never blocked by page or credit gates, whatever their tier.
 */

import type Stripe from 'stripe'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  BILLING_ENFORCEMENT_START,
  CREDIT_COSTS,
  PLAN_LIMITS,
  isEntitledStatus,
  isStoredPlanId,
  normalizePlanId,
  planFromLookupKey,
  type CreditFeature,
  type PlanId,
  type PlanLimits,
} from '@/lib/billing/plans'

type AdminClient = ReturnType<typeof createAdminClient>

export interface Entitlements {
  plan: PlanId
  /** Raw Stripe subscription status; 'none' when free-by-default. */
  status: string
  limits: PlanLimits
  /** Credit window start; null ⇒ lifetime window (free plan). */
  periodStart: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  /** Kept even for canceled subs so the Portal link still works. */
  stripeCustomerId: string | null
  /** Pre-billing account — page/credit gates never block it. */
  grandfathered: boolean
}

const FREE_DEFAULTS: Omit<Entitlements, 'stripeCustomerId' | 'grandfathered'> = {
  plan: 'free',
  status: 'none',
  limits: PLAN_LIMITS.free,
  periodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
}

/**
 * True for accounts created before billing enforcement launched.
 * Reads public.users.created_at (synced from auth.users at signup).
 * Fails open to true — never let a lookup error block an existing user.
 */
export async function isGrandfathered(
  admin: AdminClient,
  userId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('users')
    .select('created_at')
    .eq('id', userId)
    .maybeSingle()
  if (error) {
    console.error('[billing] grandfather lookup failed:', error.message)
    return true
  }
  if (!data?.created_at) return true
  return new Date(data.created_at) < new Date(BILLING_ENFORCEMENT_START)
}

export async function getUserPlan(
  admin: AdminClient,
  userId: string,
): Promise<Entitlements> {
  const grandfathered = await isGrandfathered(admin, userId)

  const { data, error } = await admin
    .from('billing_subscriptions')
    .select(
      'plan, status, stripe_customer_id, current_period_start, current_period_end, cancel_at_period_end',
    )
    .eq('user_id', userId)
    .maybeSingle()

  if (error) {
    // Table missing (migration not applied) or transient failure —
    // degrade to free defaults, loudly.
    console.error('[billing] getUserPlan read failed:', error.message)
    return { ...FREE_DEFAULTS, stripeCustomerId: null, grandfathered }
  }

  if (!data || !isEntitledStatus(data.status) || !isStoredPlanId(data.plan)) {
    return {
      ...FREE_DEFAULTS,
      stripeCustomerId: data?.stripe_customer_id ?? null,
      grandfathered,
    }
  }

  const plan = normalizePlanId(data.plan)
  return {
    plan,
    status: data.status,
    limits: PLAN_LIMITS[plan],
    periodStart: data.current_period_start,
    currentPeriodEnd: data.current_period_end,
    cancelAtPeriodEnd: data.cancel_at_period_end,
    stripeCustomerId: data.stripe_customer_id,
    grandfathered,
  }
}

export async function getPublishedPageCount(
  admin: AdminClient,
  userId: string,
): Promise<number> {
  const { count, error } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', userId)
    .not('published_slug', 'is', null)
  if (error) {
    console.error('[billing] page count failed:', error.message)
    return 0
  }

  // Multi-page sites: every page of a live site consumes a plan slot,
  // same as a standalone published doc. Fails open (0) if the sites
  // migration hasn't been applied — reads never block on billing.
  let sitePages = 0
  const { count: siteCount, error: siteError } = await admin
    .from('documents')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', userId)
    .is('published_slug', null)
    .not('site_id', 'is', null)
    .not('page_slug', 'is', null)
  if (siteError) {
    console.error('[billing] site page count skipped:', siteError.message)
  } else {
    sitePages = siteCount ?? 0
  }

  return (count ?? 0) + sitePages
}

export type PublishGate =
  | { ok: true }
  | { ok: false; used: number; limit: number }

/** Gate for net-new publishes. Entitlements may be passed to avoid a re-read. */
export async function canPublishNewPage(
  admin: AdminClient,
  userId: string,
  entitlements?: Entitlements,
): Promise<PublishGate> {
  const ent = entitlements ?? (await getUserPlan(admin, userId))
  if (ent.grandfathered) return { ok: true }
  const used = await getPublishedPageCount(admin, userId)
  if (used < ent.limits.maxPublishedPages) return { ok: true }
  return { ok: false, used, limit: ent.limits.maxPublishedPages }
}

/** Credits used since periodStart (or all-time when null — free plan). */
export async function getCreditsUsed(
  admin: AdminClient,
  userId: string,
  periodStart: string | null,
): Promise<number> {
  let query = admin
    .from('ai_usage_events')
    .select('credits')
    .eq('user_id', userId)
  if (periodStart) query = query.gte('created_at', periodStart)
  const { data, error } = await query
  if (error) {
    console.error('[billing] credits sum failed:', error.message)
    return 0
  }
  return (data ?? []).reduce((sum, row) => sum + (row.credits ?? 0), 0)
}

export function creditAllowance(ent: Entitlements): number {
  return ent.limits.monthlyCredits || ent.limits.oneTimeCredits
}

export type CreditGate =
  | { ok: true; remaining: number }
  | { ok: false; used: number; allowance: number }

/**
 * Check-then-debit: refuse before the model call if the flat cost would
 * exceed the allowance; otherwise record the debit and proceed. A small
 * concurrent-request overshoot (one flat cost) is accepted for v1.
 */
export async function checkAndDebitCredits(
  admin: AdminClient,
  userId: string,
  feature: CreditFeature,
  documentId?: string | null,
): Promise<CreditGate> {
  const ent = await getUserPlan(admin, userId)
  if (ent.grandfathered) return { ok: true, remaining: Infinity }

  const allowance = creditAllowance(ent)
  const cost = CREDIT_COSTS[feature]
  const used = await getCreditsUsed(admin, userId, ent.periodStart)
  if (used + cost > allowance) {
    return { ok: false, used, allowance }
  }

  const { error } = await admin.from('ai_usage_events').insert({
    user_id: userId,
    feature,
    credits: cost,
    document_id: documentId ?? null,
  })
  if (error) {
    // Ledger unavailable (migration missing?) — fail open, loudly.
    console.error('[billing] credit debit insert failed:', error.message)
  }
  return { ok: true, remaining: allowance - used - cost }
}

// ---------------------------------------------------------------------
// Stripe subscription sync (webhook-driven)
// ---------------------------------------------------------------------

/**
 * Converge the local row on the CURRENT state of a Stripe subscription.
 * Always re-reads from the Stripe API rather than trusting the event
 * payload, so replayed and out-of-order events are harmless. Writes are
 * skipped when the triggering event is older than the last applied one.
 */
export async function syncSubscriptionState(
  admin: AdminClient,
  stripe: Stripe,
  subscriptionId: string,
  eventCreated: number,
): Promise<void> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  const customerId =
    typeof sub.customer === 'string' ? sub.customer : sub.customer.id

  // Resolve the user: existing row by customer id, else metadata.
  let userId: string | null = null
  const { data: existing } = await admin
    .from('billing_subscriptions')
    .select('user_id, last_stripe_event_at')
    .eq('stripe_customer_id', customerId)
    .maybeSingle()
  if (existing) {
    userId = existing.user_id
  } else if (sub.metadata?.user_id) {
    userId = sub.metadata.user_id
  }
  if (!userId) {
    console.error(
      `[billing] cannot resolve user for customer ${customerId} (sub ${subscriptionId}) — skipping sync`,
    )
    return
  }

  // Out-of-order guard (small tolerance for clock skew between events).
  const eventAt = new Date(eventCreated * 1000)
  if (
    existing?.last_stripe_event_at &&
    eventAt.getTime() < new Date(existing.last_stripe_event_at).getTime() - 5000
  ) {
    return
  }

  const price = sub.items.data[0]?.price
  const mapped = planFromLookupKey(price?.lookup_key)
  const entitled = isEntitledStatus(sub.status)
  if (entitled && !mapped) {
    console.error(
      `[billing] unknown price lookup_key "${price?.lookup_key}" on sub ${subscriptionId} — leaving plan unchanged`,
    )
    return
  }

  // Period timestamps live on the subscription item in current Stripe
  // API versions (falling back to the legacy top-level fields).
  const item = sub.items.data[0] as unknown as Record<string, unknown>
  const legacy = sub as unknown as Record<string, unknown>
  const periodStart =
    (item?.current_period_start as number) ??
    (legacy.current_period_start as number) ??
    null
  const periodEnd =
    (item?.current_period_end as number) ??
    (legacy.current_period_end as number) ??
    null
  const toIso = (s: number | null) =>
    s ? new Date(s * 1000).toISOString() : null

  const { error } = await admin.from('billing_subscriptions').upsert(
    {
      user_id: userId,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      stripe_price_id: price?.id ?? null,
      plan: entitled && mapped ? mapped.plan : 'free',
      status: sub.status,
      billing_interval: price?.recurring?.interval ?? null,
      current_period_start: toIso(periodStart),
      current_period_end: toIso(periodEnd),
      cancel_at_period_end: sub.cancel_at_period_end,
      last_stripe_event_at: eventAt.toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (error) {
    console.error('[billing] subscription upsert failed:', error.message)
  }
}

/** Mark a fully-deleted subscription's user back to free. */
export async function clearSubscription(
  admin: AdminClient,
  customerId: string,
  eventCreated: number,
): Promise<void> {
  const { error } = await admin
    .from('billing_subscriptions')
    .update({
      plan: 'free',
      status: 'canceled',
      stripe_subscription_id: null,
      stripe_price_id: null,
      billing_interval: null,
      current_period_start: null,
      current_period_end: null,
      cancel_at_period_end: false,
      last_stripe_event_at: new Date(eventCreated * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('stripe_customer_id', customerId)
  if (error) {
    console.error('[billing] clearSubscription failed:', error.message)
  }
}

/**
 * Ensure a Stripe customer exists for the user and its id is persisted.
 * Called from the checkout route before creating a session.
 */
export async function ensureStripeCustomer(
  admin: AdminClient,
  stripe: Stripe,
  userId: string,
  email: string | undefined,
): Promise<string> {
  const { data } = await admin
    .from('billing_subscriptions')
    .select('stripe_customer_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (data?.stripe_customer_id) return data.stripe_customer_id

  const customer = await stripe.customers.create({
    email,
    metadata: { user_id: userId },
  })
  const { error } = await admin.from('billing_subscriptions').upsert(
    {
      user_id: userId,
      stripe_customer_id: customer.id,
      plan: 'free',
      status: 'none',
    },
    { onConflict: 'user_id' },
  )
  if (error) {
    console.error('[billing] customer upsert failed:', error.message)
  }
  return customer.id
}

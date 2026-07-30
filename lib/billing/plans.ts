/**
 * Single source of truth for plan entitlements and the Stripe price
 * mapping. Client-safe: pure constants, no server imports — the
 * marketing tier copy (components/pricing/tiers.ts) interpolates these
 * numbers so enforcement and pricing-page claims can never drift.
 *
 * Stripe prices are resolved by lookup_key (`${plan}_${interval}`,
 * e.g. "pro_annual") rather than env-pinned price IDs, so the same
 * code works in test and live mode with zero price-ID env vars.
 */

export type PlanId = 'free' | 'starter' | 'pro'
/** Kept temporarily so existing Business subscriptions normalize to Pro. */
export type StoredPlanId = PlanId | 'business'
export type BillingInterval = 'monthly' | 'annual'

export interface PlanLimits {
  maxPublishedPages: number
  /** Credits granted per Stripe billing period. 0 for free. */
  monthlyCredits: number
  /** Lifetime grant for the free plan. 0 for paid plans. */
  oneTimeCredits: number
}

export const PLAN_LIMITS: Record<StoredPlanId, PlanLimits> = {
  free: { maxPublishedPages: 5, monthlyCredits: 0, oneTimeCredits: 5000 },
  starter: { maxPublishedPages: 50, monthlyCredits: 4000, oneTimeCredits: 0 },
  pro: { maxPublishedPages: 250, monthlyCredits: 20000, oneTimeCredits: 0 },
  // Legacy alias. Existing Stripe prices and rows converge on Pro during sync.
  business: { maxPublishedPages: 250, monthlyCredits: 20000, oneTimeCredits: 0 },
}

export const PAID_PLANS: readonly PlanId[] = ['starter', 'pro']

/**
 * Accounts created before this instant are grandfathered: page-limit
 * and credit gates never block them, whatever their tier. Enforcement
 * only applies to accounts created after billing launched.
 */
export const BILLING_ENFORCEMENT_START = '2026-07-03T00:00:00Z'

/** Flat credit cost per AI action. Product knobs — tune before launch. */
export const CREDIT_COSTS = {
  chat: 10,
  generate: 100,
  beautify: 100,
  comment_ai: 10,
} as const
export type CreditFeature = keyof typeof CREDIT_COSTS

/**
 * Stripe subscription statuses that keep paid entitlements. `past_due`
 * is included as a grace period — Stripe cancels the subscription (and
 * we get customer.subscription.deleted) if retries keep failing.
 */
export const ENTITLED_STATUSES = ['active', 'trialing', 'past_due'] as const

export function isEntitledStatus(status: string): boolean {
  return (ENTITLED_STATUSES as readonly string[]).includes(status)
}

export function isStoredPlanId(value: string): value is StoredPlanId {
  return value in PLAN_LIMITS
}

export function normalizePlanId(plan: StoredPlanId): PlanId {
  return plan === 'business' ? 'pro' : plan
}

export function isPurchasablePlanId(
  value: string,
): value is Exclude<PlanId, 'free'> {
  return value === 'starter' || value === 'pro'
}

/** Lookup key for a paid plan's Stripe price, e.g. "starter_monthly". */
export function lookupKeyFor(
  plan: Exclude<PlanId, 'free'>,
  interval: BillingInterval,
): string {
  return `${plan}_${interval}`
}

export function planFromLookupKey(
  key: string | null | undefined,
): { plan: PlanId; interval: BillingInterval } | null {
  if (!key) return null
  const match = /^(starter|pro|business)_(monthly|annual)$/.exec(key)
  if (!match) return null
  return {
    plan: match[1] === 'business' ? 'pro' : (match[1] as PlanId),
    interval: match[2] as BillingInterval,
  }
}

/**
 * Shared pricing tier data — consumed by the full pricing page
 * (pricing-content.tsx) and the compact landing-page preview
 * (landing-pricing.tsx) so prices/limits stay in one place.
 *
 * Enforced numbers (pages, credits) are interpolated from
 * lib/billing/plans.ts so the marketing copy can never drift from
 * what the billing gates actually enforce.
 *
 * Human-controlled publishing and collaborative creation are kept distinct.
 */

import { PLAN_LIMITS, type PlanId } from '@/lib/billing/plans'

export interface Tier {
  name: string
  /** Billing plan id — keys checkout links and limit lookups. */
  plan: PlanId | null
  blurb: string
  /** Monthly price in USD; null for a sales-assisted plan. */
  monthly: number | null
  badge?: string
  cta: string
  href: string
  highlight?: boolean
  /** One-line summary used by the compact landing preview. */
  summary: string
  features: string[]
}

const L = PLAN_LIMITS
const n = (x: number) => x.toLocaleString('en-US')

export const TIERS: Tier[] = [
  {
    name: 'Free',
    plan: 'free',
    blurb: 'Create private review documents, no account needed.',
    monthly: 0,
    cta: 'Start creating',
    href: '/create',
    summary: 'Private collaboration, free forever.',
    features: [
      'Create private or unlisted review documents',
      'Agent skill + collaboration API (keyless)',
      `${L.free.maxPublishedPages} published pages, kept live`,
      'Human-controlled publishing from the editor',
      '100 MB storage · 15 assets/page',
      'Basic analytics (7 days)',
      `${n(L.free.oneTimeCredits)} AI credits to start`,
    ],
  },
  {
    name: 'Starter',
    plan: 'starter',
    blurb: 'For personal projects that stay live.',
    monthly: 10,
    badge: 'Popular',
    cta: 'Get Starter',
    href: '/auth/sign-up',
    summary: 'Custom slugs + your own domain.',
    features: [
      'Everything in Free, plus:',
      'Custom publishing slug + 1 custom domain',
      `${L.starter.maxPublishedPages} pages · live while subscribed`,
      '1 GB storage · 50 assets/page',
      'Full analytics (30 days) + CSV export',
      `${n(L.starter.monthlyCredits)} AI credits / month`,
    ],
  },
  {
    name: 'Pro',
    plan: 'pro',
    blurb: 'For power users and agent workflows.',
    monthly: 29,
    badge: 'Best value',
    cta: 'Go Pro',
    href: '/auth/sign-up',
    highlight: true,
    summary: 'Full API access + 3 domains.',
    features: [
      'Everything in Starter, plus:',
      'Full collaboration API access + webhooks',
      `${L.pro.maxPublishedPages} pages · 3 custom domains`,
      '5 GB storage · unlimited assets · 1 blog',
      'Pro analytics (90 days) + UTM tracking',
      `${n(L.pro.monthlyCredits)} AI credits / month`,
    ],
  },
  {
    name: 'Business',
    plan: 'business',
    blurb: 'For small teams and agencies.',
    monthly: 49,
    cta: 'Get Business',
    href: '/auth/sign-up',
    summary: 'Shared workspaces and team publishing.',
    features: [
      'Everything in Pro, plus:',
      'Collaboration API + shared workspaces for the team',
      `${L.business.maxPublishedPages} pages · 5 custom domains`,
      '10 GB storage · unlimited assets · 2 blogs',
      '6-month analytics retention',
      `${n(L.business.monthlyCredits)} AI credits / month`,
    ],
  },
  {
    name: 'Enterprise',
    plan: null,
    blurb: 'For companies that need identity and sharing controls.',
    monthly: null,
    badge: 'Company-wide',
    cta: 'Contact us',
    href: '/enterprise#contact',
    summary: 'SAML SSO, governed sharing, and guided rollout.',
    features: [
      'Everything in Business, plus:',
      'Enterprise workspace with admin roles',
      'SAML SSO integration and domain onboarding',
      'External sharing and public-link policies',
      'Workspace audit events and access reviews',
      'Guided pilot, rollout plan, and priority support',
      'Custom usage, retention, and commercial terms',
    ],
  },
]

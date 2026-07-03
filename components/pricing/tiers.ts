/**
 * Shared pricing tier data — consumed by the full pricing page
 * (pricing-content.tsx) and the compact landing-page preview
 * (landing-pricing.tsx) so prices/limits stay in one place.
 *
 * CLI publish is deliberately the FIRST feature row on every tier.
 */

export interface Tier {
  name: string
  blurb: string
  /** Monthly price in USD; 0 for the free tier. */
  monthly: number
  badge?: string
  cta: string
  href: string
  highlight?: boolean
  /** One-line summary used by the compact landing preview. */
  summary: string
  features: string[]
}

export const TIERS: Tier[] = [
  {
    name: 'Free',
    blurb: 'Publish from your terminal, no account needed.',
    monthly: 0,
    cta: 'Start publishing',
    href: '/developers',
    summary: 'Publish from the CLI, free forever.',
    features: [
      'Publish from the command line — one command, live URL',
      'MCP server + agent API (keyless)',
      '5 published pages, kept live',
      'Random slug URLs',
      '100 MB storage · 15 assets/page',
      'Basic analytics (7 days)',
      '5,000 AI credits to start',
    ],
  },
  {
    name: 'Starter',
    blurb: 'For personal projects that stay live.',
    monthly: 10,
    badge: 'Popular',
    cta: 'Get Starter',
    href: '/auth/sign-up',
    summary: 'Custom slugs + your own domain.',
    features: [
      'Everything in Free, plus:',
      'CLI publish to a custom slug + 1 custom domain',
      '50 pages · live while subscribed',
      '1 GB storage · 50 assets/page',
      'Full analytics (30 days) + CSV export',
      '4,000 AI credits / month',
    ],
  },
  {
    name: 'Pro',
    blurb: 'For power users and agent workflows.',
    monthly: 29,
    badge: 'Best value',
    cta: 'Go Pro',
    href: '/auth/sign-up',
    highlight: true,
    summary: 'Full API access + 3 domains.',
    features: [
      'Everything in Starter, plus:',
      'CLI publish + full REST API access + webhooks',
      '100 pages · 3 custom domains',
      '5 GB storage · unlimited assets · 1 blog',
      'Pro analytics (90 days) + UTM tracking',
      '12,000 AI credits / month',
    ],
  },
  {
    name: 'Business',
    blurb: 'For teams and agencies.',
    monthly: 49,
    cta: 'Get Business',
    href: '/auth/sign-up',
    summary: 'For teams — shared folders, 5 domains.',
    features: [
      'Everything in Pro, plus:',
      'CLI + API + shared folders for the team',
      '250 pages · 5 custom domains',
      '10 GB storage · unlimited assets · 2 blogs',
      '6-month analytics retention',
      '20,000 AI credits / month',
    ],
  },
]

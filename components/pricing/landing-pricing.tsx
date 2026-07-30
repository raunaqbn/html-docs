import Link from 'next/link'
import { Check, ArrowRight } from 'lucide-react'
import { TIERS } from '@/components/pricing/tiers'

/**
 * Compact pricing preview for the landing page — a one-line-per-tier summary
 * with prices, linking through to the full /pricing page. Server component
 * (no interactivity); the full page owns the billing toggle + FAQ.
 */
export function LandingPricing() {
  return (
    <section className="border-b" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto max-w-6xl px-8 py-14">
        <div className="mb-8 text-center">
          <p className="eyebrow mb-3">Pricing</p>
          <h2 className="font-serif text-3xl font-semibold tracking-tight">
            Start free. Publish from the command line.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm text-muted-foreground">
            One command, a live URL in seconds — no account needed. Upgrade for
            custom domains, more pages, API access, and AI credits.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TIERS.map((tier) => (
            <div
              key={tier.name}
              className={`relative flex flex-col rounded-2xl border bg-card p-5 ${
                tier.highlight ? 'border-accent' : 'border-border'
              }`}
            >
              {tier.badge && (
                <span
                  className="absolute -top-3 left-5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{ background: 'var(--accent-soft)', color: 'var(--accent-deep)' }}
                >
                  {tier.badge}
                </span>
              )}
              <h3 className="font-serif text-lg">{tier.name}</h3>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="font-serif text-3xl font-semibold">
                  {tier.monthly === null ? 'Custom' : `$${tier.monthly}`}
                </span>
                <span className="text-xs text-muted-foreground">
                  {tier.monthly === null ? '' : tier.monthly === 0 ? 'forever' : '/mo'}
                </span>
              </div>
              <p className="mt-2 flex items-start gap-1.5 text-sm text-muted-foreground">
                <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                {tier.summary}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-8 text-center">
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition-colors hover:bg-accent-deep"
          >
            See full pricing
            <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </section>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Check, Terminal, Copy, ChevronDown } from 'lucide-react'
import { AppNav } from '@/components/app-nav'
import { useAuth } from '@/lib/auth-context'

/**
 * Pricing page. The headline, first-tier feature, and every plan lead with the
 * command-line publish flow — CLI publishing is positioned as the flagship
 * capability, not a buried extra.
 */

type Billing = 'monthly' | 'annual'

interface Tier {
  name: string
  blurb: string
  monthly: number
  badge?: string
  cta: string
  href: string
  highlight?: boolean
  features: string[]
}

// CLI publish is deliberately the FIRST feature row on every tier.
const TIERS: Tier[] = [
  {
    name: 'Free',
    blurb: 'Publish from your terminal, no account needed.',
    monthly: 0,
    cta: 'Start publishing',
    href: '/developers',
    features: [
      'Publish from the command line — one command, live URL',
      'MCP server + agent API (keyless)',
      '5 pages · pages expire after 7 days',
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

const TOPUPS = [
  { credits: '2,000', price: '$2.50', per: '$1.25 / 1k' },
  { credits: '5,000', price: '$5.00', per: '$1.00 / 1k', badge: 'Popular' },
  { credits: '15,000', price: '$12.00', per: '$0.80 / 1k' },
  { credits: '50,000', price: '$35.00', per: '$0.70 / 1k', badge: 'Best value' },
  { credits: '150,000', price: '$90.00', per: '$0.60 / 1k' },
]

const FAQS: { q: string; a: string }[] = [
  {
    q: 'Can I really publish from the command line?',
    a: "Yes — that's the whole point. `npx @html-docs/cli publish page.html` returns a live URL in seconds. No account, no config, no hosting to set up. Every plan (including Free) leads with it.",
  },
  {
    q: 'Do I need an account to publish?',
    a: 'No. Anonymous CLI/curl publishing works on the Free tier and returns an editable URL + token. Sign in when you want your pages tied to your account, custom slugs, or a custom domain.',
  },
  {
    q: 'What are AI credits?',
    a: 'Credits power Docsmith — generating, converting, and beautifying docs with AI. Each plan includes a monthly allotment; you can top up any time and topup credits never expire.',
  },
  {
    q: 'Can agents publish for me?',
    a: 'Yes. The MCP server and keyless agent API let Claude Code, Cursor, Windsurf, and Cline publish and edit docs directly — same first-class CLI flow, driven by your agent.',
  },
  { q: 'Can I change plans later?', a: 'Anytime — upgrade or downgrade and the change is prorated.' },
]

export function PricingContent() {
  const { user } = useAuth()
  const [billing, setBilling] = useState<Billing>('monthly')
  const [copied, setCopied] = useState(false)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const price = (m: number) =>
    m === 0 ? 0 : billing === 'annual' ? Math.round(m * 10) : m

  const copyCmd = async () => {
    await navigator.clipboard.writeText('npx @html-docs/cli publish page.html')
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <main className="min-h-screen bg-background">
      <AppNav active="pricing" />

      {/* Hero — CLI publishing front and center */}
      <section className="mx-auto max-w-4xl px-6 pt-16 pb-10 text-center">
        <p className="eyebrow mb-3">Pricing</p>
        <h1 className="font-serif text-4xl sm:text-5xl leading-tight tracking-tight">
          Publish HTML from your command line.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
          One command, a live URL in seconds — no hosting, no setup. Start free,
          upgrade when you&apos;re ready.
        </p>

        <button
          onClick={copyCmd}
          className="group mx-auto mt-7 flex w-full max-w-md items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left font-mono text-sm shadow-sm transition-colors hover:border-accent"
          title="Copy"
        >
          <Terminal className="size-4 shrink-0 text-accent" />
          <span className="flex-1 truncate">npx @html-docs/cli publish page.html</span>
          {copied ? (
            <Check className="size-4 shrink-0 text-emerald-600" />
          ) : (
            <Copy className="size-4 shrink-0 text-muted-foreground group-hover:text-accent" />
          )}
        </button>

        {/* Billing toggle */}
        <div className="mt-8 inline-flex items-center gap-1 rounded-full border border-border bg-card p-1 text-sm">
          {(['monthly', 'annual'] as const).map((b) => (
            <button
              key={b}
              onClick={() => setBilling(b)}
              className={`rounded-full px-4 py-1.5 font-medium transition-colors ${
                billing === b
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {b === 'monthly' ? 'Monthly' : 'Annual'}
              {b === 'annual' && (
                <span className="ml-1.5 text-xs opacity-80">2 months free</span>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Tiers */}
      <section className="mx-auto grid max-w-6xl gap-5 px-6 pb-16 sm:grid-cols-2 lg:grid-cols-4">
        {TIERS.map((tier) => (
          <div
            key={tier.name}
            className={`relative flex flex-col rounded-2xl border bg-card p-6 shadow-sm ${
              tier.highlight ? 'border-accent ring-1 ring-accent' : 'border-border'
            }`}
          >
            {tier.badge && (
              <span
                className="absolute -top-3 left-6 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent-deep)' }}
              >
                {tier.badge}
              </span>
            )}
            <h3 className="font-serif text-xl">{tier.name}</h3>
            <p className="mt-1 min-h-10 text-sm text-muted-foreground">{tier.blurb}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="font-serif text-4xl font-semibold">${price(tier.monthly)}</span>
              <span className="text-sm text-muted-foreground">
                {tier.monthly === 0 ? 'forever' : billing === 'annual' ? '/year' : '/month'}
              </span>
            </div>
            <Link
              href={user ? tier.href : tier.href}
              className={`mt-5 block rounded-lg px-4 py-2.5 text-center text-sm font-medium transition-colors ${
                tier.highlight
                  ? 'bg-accent text-accent-foreground hover:bg-accent-deep'
                  : 'border border-border hover:bg-secondary'
              }`}
            >
              {tier.cta}
            </Link>
            <ul className="mt-6 space-y-2.5 text-sm">
              {tier.features.map((f, i) => (
                <li key={i} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-accent" />
                  <span className={i === 0 && f.startsWith('Everything') ? 'font-medium' : ''}>
                    {f}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Credit topups */}
      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="rounded-2xl border border-border bg-card p-8">
          <div className="mb-6 text-center">
            <h2 className="font-serif text-2xl">Need more AI credits?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Credits never expire and work with any plan — including Free.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {TOPUPS.map((t) => (
              <div
                key={t.credits}
                className="relative rounded-xl border border-border p-4 text-center"
              >
                {t.badge && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-foreground">
                    {t.badge}
                  </span>
                )}
                <div className="font-serif text-lg font-semibold">{t.credits}</div>
                <div className="text-xs text-muted-foreground">credits</div>
                <div className="mt-2 text-xl font-semibold">{t.price}</div>
                <div className="text-xs text-muted-foreground">{t.per}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-6 pb-24">
        <h2 className="mb-6 text-center font-serif text-2xl">Frequently asked</h2>
        <div className="divide-y divide-border rounded-2xl border border-border bg-card">
          {FAQS.map((f, i) => (
            <div key={i}>
              <button
                onClick={() => setOpenFaq(openFaq === i ? null : i)}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
              >
                <span className="font-medium">{f.q}</span>
                <ChevronDown
                  className={`size-4 shrink-0 text-muted-foreground transition-transform ${
                    openFaq === i ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {openFaq === i && (
                <p className="px-5 pb-4 -mt-1 text-sm text-muted-foreground">{f.a}</p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-12 rounded-2xl border border-accent bg-accent/5 p-8 text-center">
          <h2 className="font-serif text-2xl">Your next page is one command away.</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
            Paste HTML or point your agent at it and get a live URL in seconds.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/developers"
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground hover:bg-accent-deep"
            >
              Start publishing free
            </Link>
            <Link
              href="/agents"
              className="rounded-lg border border-border px-5 py-2.5 text-sm font-medium hover:bg-secondary"
            >
              Connect your agent
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}

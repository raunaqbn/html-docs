import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText, ExternalLink } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  creditAllowance,
  getCreditsUsed,
  getPublishedPageCount,
  getUserPlan,
} from '@/lib/billing-ops'
import { UserMenu } from '@/components/user-menu'

export const metadata = {
  title: 'Billing',
  description: 'Manage your HTML Docs subscription and usage',
}

const PLAN_LABELS: Record<string, string> = {
  free: 'Free',
  starter: 'Starter',
  pro: 'Pro',
  business: 'Business',
}

function fmtDate(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}

function Meter({ used, limit, label, note }: { used: number; limit: number; label: string; note?: string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-medium">{label}</h3>
        <span className="text-sm text-muted-foreground">
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
        <div
          className={`h-full rounded-full ${pct >= 100 ? 'bg-destructive' : 'bg-accent'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
    </div>
  )
}

/**
 * Settings → Billing. Plan badge, usage meters (published pages + AI
 * credits), and the Stripe Billing Portal / upgrade entry points.
 */
export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string; error?: string }>
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect('/auth/login')
  }

  const params = await searchParams
  const admin = createAdminClient()
  const ent = await getUserPlan(admin, user.id)
  const [pagesUsed, creditsUsed] = await Promise.all([
    getPublishedPageCount(admin, user.id),
    getCreditsUsed(admin, user.id, ent.periodStart),
  ])
  const allowance = creditAllowance(ent)
  const isPaid = ent.plan !== 'free'

  return (
    <main className="min-h-screen bg-background">
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/documents" className="flex items-center gap-2 min-w-0">
            <FileText className="size-5 text-accent shrink-0" />
            <span className="font-semibold truncate">HTML Docs</span>
          </Link>
          <nav className="flex items-center shrink-0">
            <UserMenu />
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-4 sm:px-8 py-10">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Billing</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Your plan, usage, and subscription.
          </p>
        </div>

        {params.checkout === 'success' && (
          <div className="mb-6 rounded-lg border border-accent bg-accent/10 px-4 py-3 text-sm">
            Thanks — your subscription is active. If your plan below still
            shows Free, give it a few seconds and refresh.
          </div>
        )}
        {params.error === 'portal' && (
          <div className="mb-6 rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm">
            Couldn&apos;t open the billing portal. Try again in a moment.
          </div>
        )}

        {/* Current plan */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-serif text-xl">
                {PLAN_LABELS[ent.plan] ?? ent.plan}
              </span>
              {isPaid && (
                <span className="rounded-full border border-border px-2 py-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                  {ent.status}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {ent.cancelAtPeriodEnd && ent.currentPeriodEnd
                ? `Cancels on ${fmtDate(ent.currentPeriodEnd)}.`
                : isPaid && ent.currentPeriodEnd
                  ? `Renews on ${fmtDate(ent.currentPeriodEnd)}.`
                  : ent.grandfathered
                    ? 'Early account — plan limits don’t apply to you.'
                    : 'Free plan.'}
            </p>
          </div>
          {ent.stripeCustomerId ? (
            <a
              href="/api/billing/portal"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-secondary"
            >
              Manage subscription
              <ExternalLink className="size-3.5" />
            </a>
          ) : (
            <Link
              href="/pricing"
              className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent-deep"
            >
              Upgrade
            </Link>
          )}
        </div>

        {/* Usage */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Meter
            used={pagesUsed}
            limit={ent.limits.maxPublishedPages}
            label="Published pages"
            note={
              ent.grandfathered
                ? 'Not enforced for your account.'
                : 'Unpublishing a page frees a slot.'
            }
          />
          <Meter
            used={creditsUsed}
            limit={allowance}
            label="AI credits"
            note={
              ent.grandfathered
                ? 'Not enforced for your account.'
                : ent.periodStart && ent.currentPeriodEnd
                  ? `Resets on ${fmtDate(ent.currentPeriodEnd)}.`
                  : 'One-time grant on the Free plan.'
            }
          />
        </div>
      </section>
    </main>
  )
}

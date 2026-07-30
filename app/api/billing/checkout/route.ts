/**
 * GET /api/billing/checkout?plan=pro&interval=monthly
 *
 * Starts a Stripe Checkout session for a paid plan and 303-redirects to
 * it. A GET route (not a server action) so the auth forms' `?redirect=`
 * flow can land a just-signed-up user straight into checkout.
 *
 * - Signed out → /auth/login?redirect=<this URL>
 * - Invalid/free plan → /pricing
 * - Already entitled → Billing Portal (plan changes happen there, with
 *   Stripe's default proration)
 */

import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getStripe } from '@/lib/billing/stripe'
import { ensureStripeCustomer, getUserPlan } from '@/lib/billing-ops'
import {
  isPurchasablePlanId,
  lookupKeyFor,
  type BillingInterval,
} from '@/lib/billing/plans'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin
  const plan = req.nextUrl.searchParams.get('plan') ?? ''
  const interval = (req.nextUrl.searchParams.get('interval') ??
    'monthly') as BillingInterval

  if (
    !isPurchasablePlanId(plan) ||
    !['monthly', 'annual'].includes(interval)
  ) {
    return NextResponse.redirect(`${origin}/pricing`, 303)
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    const selfUrl = `/api/billing/checkout?plan=${plan}&interval=${interval}`
    return NextResponse.redirect(
      `${origin}/auth/login?redirect=${encodeURIComponent(selfUrl)}`,
      303,
    )
  }

  try {
    const admin = createAdminClient()
    const stripe = getStripe()

    // Existing subscribers manage/change plans in the Portal instead of
    // stacking a second subscription via Checkout.
    const ent = await getUserPlan(admin, user.id)
    if (ent.plan !== 'free' && ent.stripeCustomerId) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: ent.stripeCustomerId,
        return_url: `${origin}/settings/billing`,
      })
      return NextResponse.redirect(portal.url, 303)
    }

    const customerId = await ensureStripeCustomer(
      admin,
      stripe,
      user.id,
      user.email ?? undefined,
    )

    const lookupKey = lookupKeyFor(plan, interval)
    const prices = await stripe.prices.list({
      lookup_keys: [lookupKey],
      limit: 1,
    })
    const price = prices.data[0]
    if (!price) {
      console.error(`[billing] no Stripe price with lookup_key "${lookupKey}"`)
      return NextResponse.redirect(`${origin}/pricing?error=price`, 303)
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      client_reference_id: user.id,
      line_items: [{ price: price.id, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      success_url: `${origin}/settings/billing?checkout=success`,
      cancel_url: `${origin}/pricing`,
    })
    if (!session.url) {
      console.error('[billing] checkout session created without a url')
      return NextResponse.redirect(`${origin}/pricing?error=checkout`, 303)
    }
    return NextResponse.redirect(session.url, 303)
  } catch (err) {
    console.error('[billing] checkout failed:', err)
    return NextResponse.redirect(`${origin}/pricing?error=checkout`, 303)
  }
}

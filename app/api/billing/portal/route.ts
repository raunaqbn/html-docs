/**
 * GET /api/billing/portal — 303 to the Stripe Billing Portal, where
 * subscribers change plans (prorated), update cards, and cancel.
 */

import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getStripe } from '@/lib/billing/stripe'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.redirect(
      `${origin}/auth/login?redirect=${encodeURIComponent('/api/billing/portal')}`,
      303,
    )
  }

  try {
    const admin = createAdminClient()
    const { data } = await admin
      .from('billing_subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle()
    if (!data?.stripe_customer_id) {
      return NextResponse.redirect(`${origin}/pricing`, 303)
    }

    const session = await getStripe().billingPortal.sessions.create({
      customer: data.stripe_customer_id,
      return_url: `${origin}/settings/billing`,
    })
    return NextResponse.redirect(session.url, 303)
  } catch (err) {
    console.error('[billing] portal failed:', err)
    return NextResponse.redirect(`${origin}/settings/billing?error=portal`, 303)
  }
}

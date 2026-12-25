/**
 * POST /api/billing/webhook — Stripe event sink.
 *
 * Signature-verified against STRIPE_WEBHOOK_SECRET (raw body). Every
 * subscription-shaped event funnels through syncSubscriptionState,
 * which re-reads current truth from the Stripe API — so replayed,
 * duplicated, or out-of-order events all converge. Returns 200 fast;
 * 400 only for signature failures (Stripe retries those).
 *
 * Events (configure the Dashboard endpoint with exactly these):
 *   checkout.session.completed, customer.subscription.created,
 *   customer.subscription.updated, customer.subscription.deleted,
 *   invoice.paid, invoice.payment_failed
 */

import { reviewEvent } from '@/lib/review-events'
import { NextResponse, type NextRequest } from 'next/server'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { getStripe } from '@/lib/billing/stripe'
import { clearSubscription, syncSubscriptionState } from '@/lib/billing-ops'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    console.error('[billing/webhook] STRIPE_WEBHOOK_SECRET is not set')
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 500 })
  }

  const body = await req.text()
  const signature = req.headers.get('stripe-signature')
  const stripe = getStripe()

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature ?? '', secret)
  } catch (err) {
    console.error('[billing/webhook] signature verification failed:', err)
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const admin = createAdminClient()

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object
        // Bind identity first: client_reference_id → user, customer id
        // persisted, then converge on the new subscription's state.
        const userId = session.client_reference_id
        const customerId =
          typeof session.customer === 'string'
            ? session.customer
            : session.customer?.id
        if (userId && customerId) {
          const { error } = await admin.from('billing_subscriptions').upsert(
            { user_id: userId, stripe_customer_id: customerId },
            { onConflict: 'user_id' },
          )
          if (error) {
            console.error('[billing/webhook] customer bind failed:', error.message)
          }
        }
        const subId =
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription?.id
        if (subId) {
          await syncSubscriptionState(admin, stripe, subId, event.created)
        }
        break
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        await syncSubscriptionState(
          admin,
          stripe,
          event.data.object.id,
          event.created,
        )
        break
      }

      case 'customer.subscription.deleted': {
        const sub = event.data.object
        const customerId =
          typeof sub.customer === 'string' ? sub.customer : sub.customer.id
        await clearSubscription(admin, customerId, event.created)
        break
      }

      case 'invoice.paid':
      case 'invoice.payment_failed': {
        // Re-sync rolls current_period_* forward (invoice.paid) or
        // flips status to past_due (payment_failed → grace period).
        const invoice = event.data.object as Stripe.Invoice
        const raw = invoice as unknown as Record<string, unknown>
        const subField =
          raw.subscription ??
          (invoice.parent?.subscription_details?.subscription as
            | string
            | Stripe.Subscription
            | undefined)
        const subId =
          typeof subField === 'string'
            ? subField
            : ((subField as Stripe.Subscription | undefined)?.id ?? null)
        if (subId) {
          if (event.type === 'invoice.paid' && invoice.amount_paid > 0) reviewEvent('paid')
          await syncSubscriptionState(admin, stripe, subId, event.created)
        }
        break
      }

      default:
        break
    }
  } catch (err) {
    // Log but still 200 — syncSubscriptionState converges on the next
    // event; a 500 would make Stripe retry a possibly-poisoned payload
    // forever and flood the endpoint.
    console.error(`[billing/webhook] handler error for ${event.type}:`, err)
  }

  return NextResponse.json({ received: true })
}

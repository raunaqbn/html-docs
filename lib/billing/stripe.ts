import Stripe from 'stripe'

/**
 * Server-only Stripe client. The secret key lives in env
 * (STRIPE_SECRET_KEY) and must never reach the browser — hosted
 * Checkout and the Billing Portal are plain redirects, so no
 * publishable key or Stripe.js is needed anywhere.
 */
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) {
    throw new Error('Missing STRIPE_SECRET_KEY for Stripe client')
  }
  return new Stripe(key)
}

import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { fanOutEvents, runDeliveries, pruneOldRows } from '@/lib/webhooks-ops'

/**
 * Webhook delivery worker — runs on a schedule (Vercel Cron, see
 * vercel.json). Each run:
 *   1. fans new document_events out into pending webhook_deliveries,
 *   2. POSTs pending deliveries whose backoff has elapsed,
 *   3. prunes old events and settled deliveries.
 *
 * Gated on the CRON_SECRET env var — Vercel Cron sends it automatically
 * as `Authorization: Bearer <CRON_SECRET>`. The same secret lets the job
 * be triggered by any external scheduler.
 */

// This route does outbound HTTP and DB work; never statically cached.
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/webhook-deliveries] CRON_SECRET is not set')
    return NextResponse.json({ error: 'Cron not configured.' }, { status: 500 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const fan = await fanOutEvents(admin)
    const delivery = await runDeliveries(admin)
    await pruneOldRows(admin)

    return NextResponse.json({
      ok: true,
      fan_out: fan,
      delivery,
      ran_at: new Date().toISOString(),
    })
  } catch (error) {
    console.error('[cron/webhook-deliveries] run failed:', error)
    return NextResponse.json({ error: 'Cron run failed.' }, { status: 500 })
  }
}

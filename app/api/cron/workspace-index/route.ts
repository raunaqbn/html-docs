import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { runWorkspaceIndex } from '@/lib/workspace-indexer'

/**
 * Workspace semantic indexer worker — runs on a schedule (Vercel Cron, see
 * vercel.json). Each run drains pending workspace_index_jobs and reconciles
 * un-indexed workspace docs into embedded document_chunks.
 *
 * Gated on CRON_SECRET — Vercel Cron sends it as `Authorization: Bearer
 * <CRON_SECRET>`; the same secret lets any external scheduler trigger it.
 */

export const dynamic = 'force-dynamic'
// Embedding a batch of docs can take a while; give it headroom.
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[cron/workspace-index] CRON_SECRET is not set')
    return NextResponse.json({ error: 'Cron not configured.' }, { status: 500 })
  }
  if (req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  try {
    const admin = createAdminClient()
    const result = await runWorkspaceIndex(admin)
    return NextResponse.json({ ok: true, ...result, ran_at: new Date().toISOString() })
  } catch (e) {
    console.error('[cron/workspace-index] run failed:', e)
    return NextResponse.json({ error: 'Index run failed.' }, { status: 500 })
  }
}

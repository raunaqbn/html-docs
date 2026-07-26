import { NextResponse } from 'next/server'

/**
 * Compatibility endpoint for deployments that still have the former
 * Liveblocks webhook configured. Structured documents now persist and project
 * Yjs updates through Supabase, so old webhook deliveries are acknowledged and
 * ignored instead of being retried indefinitely.
 */
export async function POST() {
  return NextResponse.json({
    ok: true,
    ignored: true,
    provider: 'supabase',
  })
}

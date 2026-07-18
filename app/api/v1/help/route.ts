import { NextResponse } from 'next/server'
import { USAGE } from '../_usage'

/**
 * Conventional machine-readable API discovery endpoint. Kept as an alias of
 * /api/v1 so agents can safely try the familiar `/help` path.
 */
export async function GET() {
  return NextResponse.json(USAGE)
}

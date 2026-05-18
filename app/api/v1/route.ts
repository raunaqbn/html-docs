import { NextResponse } from 'next/server'
import { USAGE } from './_usage'

/**
 * API root. `/api/v1` is the natural entry point a human or an agent
 * tries first — serve the full contract here so it never dead-ends at a
 * 404. Identical payload to `GET /api/v1/docs`.
 */
export async function GET() {
  return NextResponse.json(USAGE)
}

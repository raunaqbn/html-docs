import { NextRequest } from 'next/server'
import { MAX_BODY_BYTES } from '../../_shared'

export const REGION_KEY_PATTERN = /^region-[a-z0-9][a-z0-9_-]{0,99}$/i

export function isRegionKey(value: unknown): value is string {
  return typeof value === 'string' && REGION_KEY_PATTERN.test(value)
}
export async function readBlockJson(
  req: NextRequest,
): Promise<
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: number; error: string }
> {
  const text = await req.text()
  if (!text.trim()) {
    return { ok: false, status: 400, error: 'Empty JSON body.' }
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'Request body too large (max 2 MB).' }
  }
  try {
    const parsed = JSON.parse(text) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Body must be a JSON object.' }
    }
    return { ok: true, body: parsed as Record<string, unknown> }
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body.' }
  }
}

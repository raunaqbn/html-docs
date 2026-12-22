import { createHash } from 'node:crypto'

/** Validate the final representation, including chrome, print mode and
 * canonical host. Always resolve publication/access before calling this. */
export function publicResponse(request: Request, body: string, headers: Record<string, string>) {
  const etag = `W/"${createHash('sha256').update(body).digest('base64url')}"`
  const matches = request.headers.get('if-none-match')?.split(',').some(value =>
    value.trim() === '*' || value.trim().replace(/^W\//, '') === etag.slice(2))
  return new Response(matches ? null : body, {
    status: matches ? 304 : 200,
    headers: {
      ...headers,
      ETag: etag,
      'Cache-Control': 'public, no-cache, must-revalidate',
    },
  })
}

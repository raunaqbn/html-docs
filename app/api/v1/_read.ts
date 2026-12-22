import { NextResponse, type NextRequest } from 'next/server'

/** One budget across auth, retries, pagination and response construction.
 * Stop fetches as well as the response wait (the SDK can be in retry sleep).
 * Only wrap reads: never tell a client to retry an ambiguous write. */
export async function timedRead(
  req: NextRequest,
  read: (signal: AbortSignal, mark: (stage: string) => void) => Promise<NextResponse>,
  timeoutMs = 15_000,
) {
  const started = performance.now()
  let previous = started
  const timings: string[] = []
  const mark = (stage: string) => {
    const now = performance.now()
    timings.push(`${stage};dur=${(now - previous).toFixed(1)}`)
    previous = now
  }
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, req.signal])
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<NextResponse>(resolve => {
    timer = setTimeout(() => {
      controller.abort()
      resolve(NextResponse.json({ error: 'Document read timed out. Retry shortly.' }, {
        status: 504, headers: { 'Retry-After': '2' },
      }))
    }, timeoutMs)
  })
  try {
    const response = await Promise.race([read(signal, mark), deadline])
    const total = performance.now() - started
    timings.push(`total;dur=${total.toFixed(1)}`)
    response.headers.set('Server-Timing', timings.join(', '))
    response.headers.set('Cache-Control', 'private, no-store')
    if (total > 2000) console.warn('[v1/docs] slow read', response.status, timings)
    return response
  } finally {
    clearTimeout(timer)
  }
}

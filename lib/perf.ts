/**
 * Dev-only latency markers. Console-logs a tagged timing every time
 * `mark()` runs after a paired `start()`. Production builds compile
 * this to no-ops.
 *
 * Usage:
 *   perf.start('enter')
 *   ...work...
 *   perf.mark('enter', 'split-call-end')
 *   ...more work...
 *   perf.end('enter', 'focus-applied')
 *
 * Output (dev console only):
 *   [perf] enter: split-call-end @ 312ms
 *   [perf] enter: focus-applied @ 487ms (total)
 *
 * The whole module short-circuits to noops when NODE_ENV !== 'development'
 * so production bundles don't pay the timing overhead.
 */

const ENABLED =
  typeof process !== 'undefined' &&
  process.env?.NODE_ENV === 'development' &&
  typeof performance !== 'undefined'

const starts = new Map<string, number>()

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now()
}

export const perf = {
  start(tag: string): void {
    if (!ENABLED) return
    starts.set(tag, now())
  },

  mark(tag: string, label: string): void {
    if (!ENABLED) return
    const t0 = starts.get(tag)
    if (t0 === undefined) return
    const elapsed = Math.round(now() - t0)
    // eslint-disable-next-line no-console
    console.log(`[perf] ${tag}: ${label} @ ${elapsed}ms`)
  },

  end(tag: string, label: string): void {
    if (!ENABLED) return
    const t0 = starts.get(tag)
    if (t0 === undefined) return
    const elapsed = Math.round(now() - t0)
    // eslint-disable-next-line no-console
    console.log(`[perf] ${tag}: ${label} @ ${elapsed}ms (total)`)
    starts.delete(tag)
  },

  cancel(tag: string): void {
    if (!ENABLED) return
    starts.delete(tag)
  },
}

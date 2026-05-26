import 'server-only'

/**
 * One-time pdfjs environment setup for Vercel serverless.
 *
 * Three problems and their fixes:
 *
 * 0. **Promise.withResolvers** — pdfjs 4.x calls Promise.withResolvers, which
 *    only landed in Node 22. Vercel may still provision Node 20. Polyfill
 *    defensively before any pdfjs code loads.
 *
 * 1. **Missing worker file** — pdfjs does `import('./pdf.worker.mjs')` with a
 *    relative path. When pdfjs-dist is bundled by Turbopack the import is
 *    resolved at build time. As a belt-and-suspenders fallback, we also
 *    pre-import the worker and set `globalThis.pdfjsWorker`.
 *
 * 2. **DataCloneError** — pdfjs's in-process "fake worker" uses
 *    `structuredClone(obj, { transfer })` in its LoopbackPort. Node.js's
 *    structuredClone chokes on certain transfer types that browsers handle
 *    fine. Patching structuredClone to retry without the `transfer` option
 *    makes it fall back to a copy (functionally identical, slightly more
 *    memory).
 *
 * Call this once before any pdfjs import.
 */
let _setup = false

export async function ensurePdfjsEnv(): Promise<void> {
  if (_setup) return
  _setup = true

  // --- Fix 0: Promise.withResolvers polyfill (Node < 22) ---
  if (typeof (Promise as { withResolvers?: unknown }).withResolvers !== 'function') {
    ;(Promise as unknown as { withResolvers: <T>() => unknown }).withResolvers =
      function withResolvers<T>() {
        let resolve!: (value: T | PromiseLike<T>) => void
        let reject!: (reason?: unknown) => void
        const promise = new Promise<T>((res, rej) => {
          resolve = res
          reject = rej
        })
        return { promise, resolve, reject }
      }
  }

  // --- Fix 1: pre-load the worker module ---
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    try {
      ;(globalThis as Record<string, unknown>).pdfjsWorker = await import(
        'pdfjs-dist/legacy/build/pdf.worker.mjs'
      )
    } catch {
      // When pdfjs-dist is bundled by Turbopack, the worker is already
      // inlined in the chunk, so this failing is fine.
    }
  }

  // --- Fix 2: patch structuredClone for transfer failures ---
  const orig = globalThis.structuredClone
  if (typeof orig === 'function') {
    globalThis.structuredClone = function patchedStructuredClone<T>(
      value: T,
      options?: StructuredSerializeOptions,
    ): T {
      try {
        return orig(value, options)
      } catch (err: unknown) {
        // Only retry without transfer on DataCloneError
        if (
          err instanceof DOMException &&
          err.name === 'DataCloneError' &&
          options?.transfer
        ) {
          return orig(value)
        }
        throw err
      }
    } as typeof structuredClone
  }
}

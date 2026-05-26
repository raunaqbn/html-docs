import 'server-only'

/**
 * One-time pdfjs environment setup for Vercel serverless.
 *
 * Two problems and their fixes:
 *
 * 1. **Missing worker file** — pdfjs does `import('./pdf.worker.mjs')` with a
 *    relative path. Vercel's file tracer doesn't follow it, so the file is
 *    absent at runtime. pdfjs checks `globalThis.pdfjsWorker` first; we
 *    pre-import the worker via a bare specifier the bundler *does* trace.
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

  // --- Fix 1: pre-load the worker module ---
  if (!(globalThis as Record<string, unknown>).pdfjsWorker) {
    try {
      ;(globalThis as Record<string, unknown>).pdfjsWorker = await import(
        'pdfjs-dist/legacy/build/pdf.worker.mjs'
      )
    } catch {
      // Fall through — pdfjs will attempt its own import.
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

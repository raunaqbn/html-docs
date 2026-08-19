'use client'

/**
 * Client-side serialization for structural document mutations.
 *
 * Every structural server action is a read-modify-write against the document
 * shell: it re-reads `documents.html_content` from Postgres, applies the
 * operation with cheerio, and commits under a compare-and-swap on the whole
 * shell string. Nothing on the client made those calls wait for one another —
 * each Enter, block delete, convert, or slash-insert fired its own independent
 * request — so two mutations issued inside one round-trip both read the same
 * pre-mutation shell.
 *
 * The consequences were losing user text:
 *
 *   • The second commit asks the server to operate on a region that the first
 *     commit has not committed yet, so `applyStructuralOp` cannot find it and
 *     returns `Region not found`.
 *   • Or both reads succeed and the later CAS is rejected with
 *     "Document changed in another session."
 *
 * Either way the client treats it as terminal — toast plus a refetch that
 * overwrites local state — after it has already called `discard()` on the
 * affected regions, dropping their queued content and localStorage drafts on
 * the assumption the commit would succeed.
 *
 * Optimistic concurrency control is only safe when the loser retries. Rather
 * than bolt a retry loop onto every call site, we remove the contention: one
 * in-flight structural mutation per document, so each one observes the
 * previous one's committed result. The optimistic UI is unaffected — it
 * applies immediately and these calls were already backgrounded — so this
 * costs no perceived latency.
 *
 * Scoped per document id: edits to different documents never contend.
 */

const chains = new Map<string, Promise<unknown>>()

/**
 * Run `task` after any structural mutation already queued for this document.
 * Rejections propagate to the caller but never break the chain for the next
 * mutation — one failed commit must not wedge the editor.
 */
export function serializeStructural<T>(
  documentId: string,
  task: () => Promise<T>,
): Promise<T> {
  const previous = chains.get(documentId) ?? Promise.resolve()
  // `then(task, task)` so a rejected predecessor still lets the next one run.
  const result = previous.then(task, task)
  const settled = result.then(
    () => undefined,
    () => undefined,
  )
  chains.set(documentId, settled)
  void settled.then(() => {
    // Drop the entry once this document goes idle so a long session doesn't
    // retain a chain per document ever opened.
    if (chains.get(documentId) === settled) chains.delete(documentId)
  })
  return result
}

/** Test seam: forget any queued work (does not cancel in-flight requests). */
export function resetStructuralQueue(): void {
  chains.clear()
}

/**
 * Wrap a structural server action so its calls serialize per document. Every
 * structural action in `lib/actions/documents` takes `documentId` first, which
 * is the key we serialize on.
 */
export function serialized<
  Args extends [documentId: string, ...rest: unknown[]],
  Result,
>(action: (...args: Args) => Promise<Result>): (...args: Args) => Promise<Result> {
  return (...args: Args) => serializeStructural(args[0], () => action(...args))
}

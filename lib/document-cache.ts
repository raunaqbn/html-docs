import { revalidatePath, revalidateTag } from 'next/cache'

export function docCacheTag(id: string): string {
  return `doc:${id}`
}

/**
 * Request-safe document cache invalidation for route handlers and plain server
 * modules. Keep this outside `use server` modules so API callers execute the
 * invalidation directly instead of crossing a server-action boundary.
 */
export async function bustDocumentCache(id: string): Promise<void> {
  try {
    revalidateTag(docCacheTag(id), { expire: 0 })
  } catch (error) {
    // A committed document mutation must never be reported as failed merely
    // because a dev/custom runtime did not install Next's static-generation
    // request store. Live editors and the no-store refresh endpoint still read
    // the authoritative database state; production Route Handlers invalidate
    // normally.
    if (
      error instanceof Error &&
      /static generation store missing/i.test(error.message)
    ) {
      console.warn(
        `[document-cache] skipped tag invalidation for ${id}: request cache store unavailable`,
      )
      return
    }
    throw error
  }
}

/** Best-effort path invalidation that never turns an already committed API
 * mutation into a reported failure in runtimes without a Next cache store. */
export async function revalidateDocumentPaths(
  ...paths: string[]
): Promise<void> {
  try {
    for (const path of paths) revalidatePath(path)
  } catch (error) {
    if (
      error instanceof Error &&
      /static generation store missing/i.test(error.message)
    ) {
      console.warn(
        `[document-cache] skipped path invalidation for ${paths.join(', ')}: request cache store unavailable`,
      )
      return
    }
    throw error
  }
}

export async function revalidateDocumentViews(id: string): Promise<void> {
  await revalidateDocumentPaths(`/documents/${id}`, `/d/${id}`)
}

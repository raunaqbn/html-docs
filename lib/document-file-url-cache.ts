'use client'

type SuccessfulFileUrl = { ok: true; url: string }
type FileUrlResult = SuccessfulFileUrl | { ok: false; error: string }

const FILE_URL_TTL_MS = 50 * 60 * 1000
const fileUrlCache = new Map<string, { value: SuccessfulFileUrl; expiresAt: number }>()
const pendingFileUrls = new Map<string, Promise<FileUrlResult>>()

/**
 * Reuse a signed native-file URL across viewer remounts. Supabase URLs are
 * issued for one hour, so the client cache expires them ten minutes early.
 */
export async function getCachedDocumentFileUrl<T extends FileUrlResult>(
  documentId: string,
  loader: () => Promise<T>,
): Promise<T> {
  const now = Date.now()
  const cached = fileUrlCache.get(documentId)
  if (cached && cached.expiresAt > now) return cached.value as T

  const pending = pendingFileUrls.get(documentId)
  if (pending) return pending as Promise<T>

  const request = loader()
    .then((result) => {
      if (result.ok) {
        fileUrlCache.set(documentId, {
          value: result,
          expiresAt: Date.now() + FILE_URL_TTL_MS,
        })
      }
      return result
    })
    .finally(() => pendingFileUrls.delete(documentId))

  pendingFileUrls.set(documentId, request)
  return request
}

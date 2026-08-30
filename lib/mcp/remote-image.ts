import { randomUUID } from 'node:crypto'
import type { createAdminClient } from '@/lib/supabase/admin'
import {
  assertPublicHttpUrl,
  type ValidatedPublicHttpUrl,
} from '@/lib/security/public-http-url'

type AdminClient = ReturnType<typeof createAdminClient>

export const MCP_IMAGE_MAX_BYTES = 5 * 1024 * 1024

const MAX_REDIRECTS = 4
const FETCH_TIMEOUT_MS = 20_000
const BUCKET = 'doc-images'
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export type RasterImageType = {
  contentType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'
  extension: 'png' | 'jpg' | 'webp' | 'gif'
}

export type DownloadedRasterImage = RasterImageType & {
  bytes: Buffer
  sourceUrl: string
}

type DownloadDependencies = {
  fetchImpl?: typeof fetch
  validateUrl?: (value: string) => Promise<ValidatedPublicHttpUrl>
}

/** Detect supported raster formats from their encoded bytes, not HTTP headers. */
export function detectRasterImageType(bytes: Uint8Array): RasterImageType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' }
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { contentType: 'image/jpeg', extension: 'jpg' }
  }
  if (
    bytes.length >= 12 &&
    Buffer.from(bytes.subarray(0, 4)).toString('ascii') === 'RIFF' &&
    Buffer.from(bytes.subarray(8, 12)).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' }
  }
  if (bytes.length >= 6) {
    const signature = Buffer.from(bytes.subarray(0, 6)).toString('ascii')
    if (signature === 'GIF87a' || signature === 'GIF89a') {
      return { contentType: 'image/gif', extension: 'gif' }
    }
  }
  return null
}

async function readLimitedBody(response: Response): Promise<Buffer> {
  const declaredLength = Number(response.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > MCP_IMAGE_MAX_BYTES) {
    throw new Error('Image is too large (maximum 5 MB).')
  }
  if (!response.body) throw new Error('The image response had no body.')

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > MCP_IMAGE_MAX_BYTES) {
        await reader.cancel()
        throw new Error('Image is too large (maximum 5 MB).')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (total === 0) throw new Error('The image response was empty.')
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total)
}

/**
 * Download a public raster image with SSRF checks on the initial URL and every
 * redirect. The returned bytes are never decoded or re-encoded.
 */
export async function downloadRemoteRasterImage(
  sourceUrl: string,
  dependencies: DownloadDependencies = {},
): Promise<DownloadedRasterImage> {
  const fetchImpl = dependencies.fetchImpl ?? fetch
  const validateUrl = dependencies.validateUrl ?? assertPublicHttpUrl
  let currentUrl = sourceUrl

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    let validated: ValidatedPublicHttpUrl
    try {
      validated = await validateUrl(currentUrl)
    } catch (error) {
      throw new Error(
        error instanceof Error ? error.message : 'The image URL is invalid.',
      )
    }

    let response: Response
    try {
      response = await fetchImpl(validated.url, {
        cache: 'no-store',
        headers: {
          Accept: 'image/png,image/jpeg,image/webp,image/gif;q=0.9,*/*;q=0.1',
          'User-Agent': 'HTML-Docs-MCP/1.0',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      })
    } catch {
      throw new Error('HTML Docs could not download the image URL.')
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get('location')
      if (!location) throw new Error('The image URL returned an invalid redirect.')
      if (redirectCount === MAX_REDIRECTS) {
        throw new Error('The image URL redirected too many times.')
      }
      currentUrl = new URL(location, validated.url).toString()
      continue
    }

    if (!response.ok) {
      throw new Error(`The image URL returned HTTP ${response.status}.`)
    }

    const bytes = await readLimitedBody(response)
    const detected = detectRasterImageType(bytes)
    if (!detected) {
      throw new Error('The URL did not return a supported PNG, JPEG, WebP, or GIF image.')
    }
    return {
      ...detected,
      bytes,
      sourceUrl: validated.url.toString(),
    }
  }

  throw new Error('The image URL redirected too many times.')
}

/** Store the downloaded encoded bytes unchanged and return their public URL. */
export async function storeRemoteDocumentImage(options: {
  admin: AdminClient
  documentId: string
  sourceUrl: string
}): Promise<DownloadedRasterImage & { path: string; publicUrl: string }> {
  const image = await downloadRemoteRasterImage(options.sourceUrl)
  const path = `${options.documentId}/${randomUUID()}.${image.extension}`
  const { error } = await options.admin.storage.from(BUCKET).upload(
    path,
    image.bytes,
    {
      contentType: image.contentType,
      upsert: false,
      cacheControl: 'public, max-age=31536000, immutable',
    },
  )
  if (error) throw new Error(error.message || 'Image storage failed.')

  const { data } = options.admin.storage.from(BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) {
    await options.admin.storage.from(BUCKET).remove([path])
    throw new Error('Image storage succeeded but its public URL was unavailable.')
  }
  return { ...image, path, publicUrl: data.publicUrl }
}

export async function removeStoredDocumentImage(
  admin: AdminClient,
  path: string,
): Promise<void> {
  const { error } = await admin.storage.from(BUCKET).remove([path])
  if (error) console.error('[mcp.insert_image] rollback cleanup failed:', error)
}

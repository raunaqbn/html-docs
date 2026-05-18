'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin } from '@/lib/auth/admin'
import { randomUUID } from 'crypto'

const BUCKET = 'doc-images'
const MAX_BYTES = 5 * 1024 * 1024 // 5MB

// Browser MIME types we accept. Reject HEIC / HEIF for v1 — Safari
// produces those for screenshots and many viewers can't render them.
// Pre-convert client-side or paste from a different source.
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
])

const EXT_FROM_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
}

export type UploadDocImageResult =
  | { ok: true; url: string; path: string }
  | { ok: false; error: string }

/**
 * Upload an image into the doc-images bucket and return the public
 * URL. The path is `{documentId}/{uuid}.{ext}` — RLS on the bucket
 * (see scripts/sql/doc_images_bucket.sql) joins through the path's
 * doc-id prefix to verify the caller owns the document.
 *
 * We use the admin client for the actual upload AFTER an explicit
 * owner check, mirroring loadShellAsOwner in documents.ts. Goes
 * through admin so RLS doesn't have to chase the user session
 * across server-action contexts (which has been flaky for storage
 * writes in some Supabase versions).
 *
 * Server-side validation: 5MB cap, MIME allowlist. Image upload is
 * an unprivileged write path; doing the check here is the only
 * place we can rely on it (a malicious client can lie about the
 * file's headers).
 *
 * Latency: this fn is the SLOW part of the image insert flow. The
 * client should display the data URL optimistically and call this
 * in the background, swapping the rendered <img src> when this
 * resolves.
 */
export async function uploadDocImage(
  documentId: string,
  file: File,
): Promise<UploadDocImageResult> {
  // 1) Auth + ownership.
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to upload images' }

  const admin = createAdminClient()
  const { data: doc, error: docErr } = await admin
    .from('documents')
    .select('id, owner_id')
    .eq('id', documentId)
    .single()
  if (docErr || !doc) return { ok: false, error: 'Document not found' }
  if (
    doc.owner_id !== null &&
    doc.owner_id !== user.id &&
    !isAdmin(user)
  ) {
    return { ok: false, error: 'You do not have edit access to this document' }
  }

  // 2) Validate the file. The MIME check is honest — File objects
  // sent over server actions preserve the browser-set type. The size
  // check handles the upper bound; client-side validation gives us
  // the "soft" UX cap.
  const mime = file.type.toLowerCase()
  if (!ALLOWED_MIME.has(mime)) {
    return {
      ok: false,
      error: `Unsupported image type ${file.type || '(unknown)'}. Use PNG/JPG/WEBP/GIF/SVG.`,
    }
  }
  if (file.size > MAX_BYTES) {
    return {
      ok: false,
      error: `Image too large (${Math.round(file.size / 1024 / 1024)}MB). Max 5MB.`,
    }
  }

  // 3) Build the storage path. {documentId}/{uuid}.{ext} so RLS can
  // recover the doc-id from the first path segment.
  const ext = EXT_FROM_MIME[mime] ?? 'bin'
  const path = `${documentId}/${randomUUID()}.${ext}`

  // 4) Upload. `upsert: false` so a (vanishingly unlikely) UUID
  // collision surfaces as an error instead of silently overwriting.
  const { error: uploadErr } = await admin.storage
    .from(BUCKET)
    .upload(path, file, {
      contentType: mime,
      upsert: false,
      cacheControl: 'public, max-age=31536000, immutable', // year-long, content-addressed by uuid
    })
  if (uploadErr) {
    console.error('[uploadDocImage] upload error:', uploadErr)
    return { ok: false, error: uploadErr.message ?? 'Upload failed' }
  }

  // 5) Return the public URL. Bucket is public so this is unsigned
  // and stable forever.
  const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path)
  if (!pub?.publicUrl) {
    return { ok: false, error: 'Upload succeeded but URL unavailable' }
  }

  return { ok: true, url: pub.publicUrl, path }
}

/**
 * Upload a PNG produced during an import (e.g. a figure pulled out of a
 * PDF) into the doc-images bucket and return its public URL.
 *
 * Unlike uploadDocImage this runs *before* the document exists — the PDF
 * import extracts and hosts figures, builds source HTML that references
 * them, then hands that HTML to the AI redesign + importDocument pipeline.
 * So there is no doc id to scope the path or check ownership against; the
 * gate is simply "signed in". Files land under `imports/{userId}/…` and are
 * publicly readable like every other doc image.
 */
export async function uploadImportImage(
  png: Buffer | Uint8Array,
): Promise<UploadDocImageResult> {
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return { ok: false, error: 'Sign in to import documents' }

  if (png.byteLength > MAX_BYTES) {
    return { ok: false, error: 'Extracted image exceeds the 5MB limit' }
  }

  const admin = createAdminClient()
  const path = `imports/${user.id}/${randomUUID()}.png`
  const { error: uploadErr } = await admin.storage.from(BUCKET).upload(path, png, {
    contentType: 'image/png',
    upsert: false,
    cacheControl: 'public, max-age=31536000, immutable',
  })
  if (uploadErr) {
    console.error('[uploadImportImage] upload error:', uploadErr)
    return { ok: false, error: uploadErr.message ?? 'Upload failed' }
  }

  const { data: pub } = admin.storage.from(BUCKET).getPublicUrl(path)
  if (!pub?.publicUrl) {
    return { ok: false, error: 'Upload succeeded but URL unavailable' }
  }
  return { ok: true, url: pub.publicUrl, path }
}

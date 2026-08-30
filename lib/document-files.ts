export type NativeDocumentType = 'pdf' | 'audio' | 'video'

export const DOCUMENT_FILES_BUCKET = 'document-files'
// Mirrors the current Supabase project's global object-size cap. Keeping this
// client/server validation below the service limit makes upload failures clear.
export const MAX_NATIVE_DOCUMENT_BYTES = 50 * 1024 * 1024

const EXTENSION_TYPES: Record<string, NativeDocumentType> = {
  pdf: 'pdf',
  mp3: 'audio',
  m4a: 'audio',
  wav: 'audio',
  aac: 'audio',
  ogg: 'audio',
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  webm: 'video',
}

export function detectNativeDocumentType(
  fileName: string,
  mimeType = '',
): NativeDocumentType | null {
  const normalizedMime = mimeType.toLowerCase().split(';', 1)[0].trim()
  if (normalizedMime === 'application/pdf') return 'pdf'
  if (normalizedMime.startsWith('audio/')) return 'audio'
  if (normalizedMime.startsWith('video/')) return 'video'

  const extension = fileName.toLowerCase().split('.').pop() || ''
  return EXTENSION_TYPES[extension] ?? null
}

export function nativeDocumentLabel(type: NativeDocumentType): string {
  if (type === 'pdf') return 'PDF'
  if (type === 'audio') return 'audio'
  return 'video'
}

export function formatMediaTime(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const secs = safeSeconds % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

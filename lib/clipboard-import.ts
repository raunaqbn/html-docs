import { sanitizeClipboardHtml, hasRichContent, type ClipboardSource } from './clipboard-sanitize'

export type { ClipboardSource }

const MAX_PASTED_IMAGE_BYTES = 1_500_000

export interface RichPasteResult {
  html: string
  isRichContent: boolean
  source: ClipboardSource | null
}

/**
 * Extract and sanitize rich HTML from a paste event's clipboardData.
 * Returns sanitized HTML + source detection if rich content is found,
 * otherwise falls back to plain text.
 */
export function extractRichPaste(clipboardData: DataTransfer): RichPasteResult {
  const clipboardHtml = clipboardData.getData('text/html')
  const clipboardText = clipboardData.getData('text/plain')

  if (clipboardHtml && clipboardHtml.trim().length > 0 && hasRichContent(clipboardHtml)) {
    // Check if this looks like source code pasted from an editor.
    // Editors put rendered HTML on the clipboard, but the user wants the raw code.
    const trimmedPlain = clipboardText.trim()
    const looksLikeSourceCode =
      trimmedPlain.startsWith('<') &&
      trimmedPlain.includes('</') &&
      clipboardHtml.length < clipboardText.length * 3

    if (looksLikeSourceCode) {
      return { html: clipboardText, isRichContent: false, source: null }
    }

    const { html, source } = sanitizeClipboardHtml(clipboardHtml)
    return { html, isRichContent: true, source }
  }

  return { html: clipboardText, isRichContent: false, source: null }
}

export function looksLikeHtmlMarkup(value: string): boolean {
  return /<!doctype\s+html/i.test(value) ||
    /<(html|head|body|style|script|main|section|article|div|p|h[1-6]|ul|ol|li|table|blockquote|pre|br|span|strong|em|a|img)\b[^>]*>/i
      .test(value)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(new Error('Could not read pasted image.'))
    reader.readAsDataURL(file)
  })
}

export function getClipboardImageFiles(data: DataTransfer | null | undefined): File[] {
  if (!data) return []

  const files: File[] = []
  for (const item of Array.from(data.items || [])) {
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (file) files.push(file)
  }

  if (files.length > 0) return files
  return Array.from(data.files || []).filter((file) => file.type.startsWith('image/'))
}

export function validateImageFiles(files: File[]): void {
  const oversized = files.find((file) => file.size > MAX_PASTED_IMAGE_BYTES)
  if (oversized) {
    throw new Error('Pasted images must be under 1.5 MB each.')
  }
}

export function plainTextToHtml(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${block.split('\n').map(escapeHtml).join('<br>')}</p>`)
    .join('\n')
}

export async function buildClipboardImportHtml(text: string, imageFiles: File[]): Promise<string> {
  validateImageFiles(imageFiles)

  const imageHtml = await Promise.all(
    imageFiles.map(async (file, index) => {
      const src = await fileToDataUrl(file)
      const alt = file.name?.trim() || `Pasted image ${index + 1}`
      return `<figure><img src="${src}" alt="${escapeHtml(alt)}"></figure>`
    }),
  )

  const trimmedText = text.trim()
  const textHtml = trimmedText
    ? looksLikeHtmlMarkup(trimmedText)
      ? trimmedText
      : plainTextToHtml(trimmedText)
    : ''

  return [textHtml, ...imageHtml].filter(Boolean).join('\n')
}

export async function readClipboardImportHtml(): Promise<string | null> {
  if (!navigator.clipboard) return null

  const clipboard = navigator.clipboard as Clipboard & {
    read?: () => Promise<ClipboardItem[]>
  }

  const imageFiles: File[] = []
  if (clipboard.read) {
    const items = await clipboard.read()
    for (const item of items) {
      const imageType = item.types.find((type) => type.startsWith('image/'))
      if (!imageType) continue
      const blob = await item.getType(imageType)
      imageFiles.push(new File([blob], 'pasted-image', { type: imageType }))
    }
  }

  const text = await navigator.clipboard.readText().catch(() => '')
  if (imageFiles.length === 0) return text || null
  return buildClipboardImportHtml(text, imageFiles)
}

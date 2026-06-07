'use server'

import { precompileTailwindForHtml } from '@/lib/tailwind-compile'

/**
 * Server action wrapper for Tailwind precompilation. Called by
 * client components (DocPreviewPane, CreateDocumentCard) that need
 * to precompile AI-generated HTML before rendering in an iframe.
 *
 * Returns the HTML with any Tailwind CDN <script> replaced by a
 * precompiled <style> block. No-op if no Tailwind CDN is detected.
 */
export async function precompileHtml(html: string): Promise<string> {
  try {
    return await precompileTailwindForHtml(html)
  } catch (e) {
    console.error('[precompileHtml] failed:', e)
    return html
  }
}

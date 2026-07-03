/**
 * Streaming Beautify preview.
 *
 * Why a route handler (not the `previewBeautify` server action): server actions
 * return a single value, so the client sees nothing until the entire document
 * is generated. This endpoint streams the model's output as it's produced, so
 * the preview is constructed live. Apply still reuses the finished HTML (sent in
 * the final `done` event), so accepting a preview remains a fast DB write.
 *
 * Protocol (SSE):
 *   event: delta  data: {"text": "...chunk..."}   — raw generated HTML, live
 *   event: done   data: {"html": "...finalized..."} — image-restored, slide-nav,
 *                                                      Tailwind-precompiled; use
 *                                                      this for Apply
 *   event: error  data: {"error": "..."}
 */

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkAndDebitCredits } from '@/lib/billing-ops'
import { fetchAllRegionsAdmin } from '@/lib/document-api-ops'
import { reconstructHtml } from '@/lib/html-parser'
import { precompileTailwindForHtml } from '@/lib/tailwind-compile'
import {
  buildBeautifyPrompt,
  streamBeautifyModel,
  finalizeBeautifyHtml,
  injectTrustedSlideNavigation,
  canBeautifyDocument,
  wrapBlankDocStylesIfNeeded,
  stripCommentHighlights,
  BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS,
} from '@/lib/beautify-core'
import {
  DEFAULT_BEAUTIFY_PROVIDER,
  isBeautifyProviderId,
} from '@/lib/beautify-providers'
import type { BeautifyTemplateId } from '@/lib/beautify-templates'

export const runtime = 'nodejs'
// A large doc at high effort can take a while; match the model timeout budget.
export const maxDuration = 300

type Body = {
  documentId?: string
  template?: BeautifyTemplateId
  instructions?: string
  provider?: string
}

export async function POST(req: Request) {
  let body: Body
  try {
    body = (await req.json()) as Body
  } catch {
    return new Response('Invalid JSON body.', { status: 400 })
  }

  const documentId = body.documentId
  if (!documentId) return new Response('Missing documentId.', { status: 400 })
  const template: BeautifyTemplateId = body.template ?? 'auto'
  const instructions = body.instructions ?? ''
  const provider = isBeautifyProviderId(body.provider) ? body.provider : DEFAULT_BEAUTIFY_PROVIDER

  // ── Auth + access ────────────────────────────────────────────────
  const userClient = await createClient()
  const {
    data: { user },
  } = await userClient.auth.getUser()
  if (!user) return new Response('Sign in to preview.', { status: 401 })

  const admin = createAdminClient()
  const { data: doc, error: docError } = await admin
    .from('documents')
    .select('title, html_content, is_blank, owner_id')
    .eq('id', documentId)
    .single()
  if (docError || !doc) return new Response('Document not found.', { status: 404 })

  if (!(await canBeautifyDocument(admin, documentId, doc.owner_id, user))) {
    return new Response('No edit access.', { status: 403 })
  }

  const gate = await checkAndDebitCredits(admin, user.id, 'beautify', documentId)
  if (!gate.ok) {
    return new Response(
      JSON.stringify({
        error: `Out of AI credits (${gate.used}/${gate.allowance} used). Upgrade to keep beautifying.`,
        upgrade_url: '/pricing',
      }),
      { status: 402, headers: { 'Content-Type': 'application/json' } },
    )
  }

  // ── Build the source HTML ────────────────────────────────────────
  let regions: Array<{ region_key: string; content: string }>
  try {
    regions = await fetchAllRegionsAdmin(admin, documentId)
  } catch {
    return new Response('Could not read regions.', { status: 500 })
  }
  const regionMap = regions.reduce((acc, r) => {
    acc[r.region_key] = stripCommentHighlights(r.content)
    return acc
  }, {} as Record<string, string>)

  const sourceHtml = wrapBlankDocStylesIfNeeded(reconstructHtml(doc.html_content, regionMap))
  if (sourceHtml.length > BEAUTIFY_DOCUMENT_MAX_SOURCE_CHARS) {
    return new Response('Document is too large to preview.', { status: 413 })
  }

  const { systemPrompt, userContent, imageMap } = buildBeautifyPrompt(
    sourceHtml,
    doc.title,
    'Existing document',
    { template, instructions },
  )

  // ── Stream the generation ────────────────────────────────────────
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }
      try {
        let raw = ''
        for await (const chunk of streamBeautifyModel(provider, systemPrompt, userContent)) {
          raw += chunk
          send('delta', { text: chunk })
        }
        if (!raw.trim()) {
          throw new Error('The AI response was empty. Please try again.')
        }
        let finalHtml = finalizeBeautifyHtml(raw, imageMap)
        if (template === 'slide-deck') {
          finalHtml = injectTrustedSlideNavigation(finalHtml)
        }
        finalHtml = await precompileTailwindForHtml(finalHtml)
        send('done', { html: finalHtml })
      } catch (error) {
        console.error('[beautify/preview] stream error:', error)
        send('error', { error: error instanceof Error ? error.message : 'Beautify failed.' })
      } finally {
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}

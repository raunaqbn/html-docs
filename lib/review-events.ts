import { after } from 'next/server'
import type { createAdminClient } from '@/lib/supabase/admin'

type ReviewEvent =
  | 'document_created'
  | 'document_shared'
  | 'document_viewed'
  | 'document_commented'
  | 'document_revised'
  | 'second_document'
  | 'paid'

// The server analytics SDK can attach the full request URL, including share
// credentials. Emit aggregate counters only, without request or account data.
export function reviewEvent(event: ReviewEvent) {
  console.info(JSON.stringify({ metric: 'review', event }))
}

// Server actions can refresh the route after a comment or edit. Count the
// original navigation, not that refresh or a speculative route fetch.
export function recordReviewView(request: Pick<Headers, 'has' | 'get'>) {
  if (request.has('next-action') || request.has('next-router-prefetch')) return
  if (request.get('purpose') === 'prefetch') return
  reviewEvent('document_viewed')
}

export function recordCreation(
  admin: ReturnType<typeof createAdminClient>,
  ownerId: string | null,
  documentId: string,
) {
  reviewEvent('document_created')
  if (!ownerId) return

  // A bounded, best-effort read after the response. Order ties consistently
  // and compare the new ID so a batch of creates doesn't count every item.
  after(async () => {
    try {
      const { data, error } = await admin.from('documents')
        .select('id')
        .eq('owner_id', ownerId)
        .order('created_at')
        .order('id')
        .range(1, 1)
        .abortSignal(AbortSignal.timeout(1500))
      if (!error && data?.[0]?.id === documentId) reviewEvent('second_document')
    } catch {
      // Analytics must not affect the write or expose database details.
    }
  })
}

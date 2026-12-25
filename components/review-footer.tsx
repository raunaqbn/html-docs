import { Suspense } from 'react'
import { isGrandfathered } from '@/lib/billing-ops'
import { canShowReviewFooter } from '@/lib/review-footer'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Document } from '@/lib/types'

async function isFreeOwner(ownerId: string) {
  const admin = createAdminClient(AbortSignal.timeout(1200))
  const [legacy, subscription] = await Promise.all([
    isGrandfathered(admin, ownerId),
    admin.from('billing_subscriptions').select('plan').eq('user_id', ownerId).maybeSingle(),
  ])
  // Conservatively omit the footer even for former subscribers.
  return !legacy && !subscription.error && subscription.data === null
}

type Props = { document: Document; canEdit: boolean }

async function EligibleFooter({ document, canEdit }: Props) {
  if (!(await canShowReviewFooter(document, canEdit, isFreeOwner))) return null

  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 border-t bg-background px-3 py-2 text-xs text-muted-foreground print:hidden">
      <a href="/create#demo" target="_blank" rel="noopener noreferrer" className="hover:underline">
        Made with webdocs
      </a>
      <a href="/create#install" target="_blank" rel="noopener noreferrer" className="font-medium text-foreground hover:underline">
        Create your own review link →
      </a>
    </footer>
  )
}

// Stream this independently of the document. Only the rendered links reach the client.
export function ReviewFooter(props: Props) {
  return <Suspense fallback={null}><EligibleFooter {...props} /></Suspense>
}

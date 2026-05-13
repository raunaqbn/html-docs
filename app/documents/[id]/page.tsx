import { notFound, redirect } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { claimDocument, getDocument } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'

// Always re-render on request. Combined with `window.location.reload()`
// after structural mutations, this guarantees the client never sees a
// stale doc — the prior failure mode was: delete a region, the DB
// updated, but the client kept showing the deleted region forever
// (because React state and the server-cached page diverged), and any
// follow-up action failed with "region not found" until a manual reload.
export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ claim?: string }>
}

export default async function DocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { claim } = await searchParams

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const document = await getDocument(id)

  // Anonymous users who saved a doc, then signed in / signed up, are bounced
  // back here with `?claim=true`. Transfer ownership before rendering so the
  // doc immediately shows up on their dashboard, then drop the query param so
  // a refresh doesn't keep re-running this.
  if (claim === 'true') {
    if (!user) {
      redirect(`/auth/login?redirect=${encodeURIComponent(`/documents/${id}?claim=true`)}`)
    }
    await claimDocument(id)
    redirect(`/documents/${id}`)
  }

  if (!document) {
    notFound()
  }

  if (!user && document.owner_id !== null) {
    redirect(`/auth/login?redirect=${encodeURIComponent(`/documents/${id}`)}`)
  }

  return <DocumentViewer document={document} />
}

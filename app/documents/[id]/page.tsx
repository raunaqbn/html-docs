import { notFound, redirect } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { claimDocument, getDocument } from '@/lib/actions/documents'

// Always re-render on request. Without this, Next.js caches the RSC payload
// and router.refresh() (used by duplicate / insert / delete) hands back the
// same stale doc — the structural mutation lands in the DB but the UI never
// sees the new regions.
export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ claim?: string }>
}

export default async function DocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { claim } = await searchParams

  // Anonymous users who saved a doc, then signed in / signed up, are bounced
  // back here with `?claim=true`. Transfer ownership before rendering so the
  // doc immediately shows up on their dashboard, then drop the query param so
  // a refresh doesn't keep re-running this.
  if (claim === 'true') {
    await claimDocument(id)
    redirect(`/documents/${id}`)
  }

  const document = await getDocument(id)

  if (!document) {
    notFound()
  }

  return <DocumentViewer document={document} />
}

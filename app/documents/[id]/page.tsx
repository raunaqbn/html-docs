import { notFound, redirect } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { claimDocument, getDocument } from '@/lib/actions/documents'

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

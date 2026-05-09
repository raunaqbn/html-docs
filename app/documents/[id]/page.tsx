import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocument } from '@/lib/actions/documents'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function DocumentPage({ params }: PageProps) {
  const { id } = await params
  const document = await getDocument(id)

  if (!document) {
    notFound()
  }

  return <DocumentViewer document={document} />
}

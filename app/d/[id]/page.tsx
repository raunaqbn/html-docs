import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { createClient } from '@/lib/supabase/server'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string }>
}

export default async function SharedDocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { token } = await searchParams
  
  const supabase = await createClient()

  // Fetch the document
  const { data: document, error } = await supabase
    .from('documents')
    .select(`
      id,
      title,
      html_content,
      owner_id,
      visibility,
      share_token,
      created_at,
      updated_at,
      regions:editable_regions(*)
    `)
    .eq('id', id)
    .single()

  if (error || !document) {
    notFound()
  }

  // Check visibility
  const isPublic = document.visibility === 'public'
  const isUnlisted = document.visibility === 'unlisted'
  
  // For unlisted documents, verify the token
  if (isUnlisted && document.share_token) {
    if (token !== document.share_token) {
      notFound()
    }
  }

  // For private documents, don't allow access
  if (document.visibility === 'private') {
    notFound()
  }

  // Transform regions to match expected format
  const documentWithRegions = {
    ...document,
    regions: (document.regions || []).map((r: any) => ({
      region_key: r.region_key,
      content: r.content,
    })),
  }

  return <DocumentViewer document={documentWithRegions} isShared={true} />
}

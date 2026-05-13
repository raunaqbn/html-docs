import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentCached } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { isAdmin } from '@/lib/auth/admin'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string }>
}

/**
 * Generate OpenGraph / Twitter metadata so shared links show the doc title
 * and a description in previews (Slack, iMessage, Twitter, etc.).
 */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params

  // Lightweight query — only fetch the fields we need for the preview.
  const supabase = await createClient()
  const { data: doc } = await supabase
    .from('documents')
    .select('title, visibility')
    .eq('id', id)
    .single()

  if (!doc || doc.visibility === 'private') {
    return { title: 'Document — HTML Docs' }
  }

  const title = doc.title || 'Untitled Document'

  return {
    title: `${title} — HTML Docs`,
    description: `View and collaborate on "${title}" in HTML Docs.`,
    openGraph: {
      title: `${title} — HTML Docs`,
      description: `View and collaborate on "${title}" in HTML Docs.`,
      type: 'article',
      siteName: 'HTML Docs',
    },
    twitter: {
      card: 'summary',
      title: `${title} — HTML Docs`,
      description: `View and collaborate on "${title}" in HTML Docs.`,
    },
  }
}

export default async function SharedDocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { token } = await searchParams

  // Cached read path (60s ISR + tag-based invalidation). Uses the
  // admin client internally so it's user-agnostic and CDN-friendly;
  // we still apply the visibility / token checks below before
  // rendering, so no private doc ever leaks.
  const document = await getDocumentCached(id)

  if (!document) {
    notFound()
  }

  // Admins (per ADMIN_USER_EMAILS / ADMIN_USER_IDS) bypass visibility
  // checks entirely so they can support users on private docs.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const isAdminViewer = isAdmin(user)

  if (!isAdminViewer) {
    // For unlisted documents, verify the token
    if (document.visibility === 'unlisted' && document.share_token) {
      if (token !== document.share_token) {
        notFound()
      }
    }

    // For private documents, don't allow access
    if (document.visibility === 'private') {
      notFound()
    }
  }

  return <DocumentViewer document={document} isShared={true} />
}

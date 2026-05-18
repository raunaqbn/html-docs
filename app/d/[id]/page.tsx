import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { SharedDocAccessTracker } from '@/components/shared-doc-access-tracker'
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

  const ogImage = {
    url: `/api/og/${id}`,
    width: 1200,
    height: 630,
    alt: `${title} — HTML Docs`,
  }

  return {
    title: `${title} — HTML Docs`,
    description: `View and collaborate on "${title}" in HTML Docs.`,
    openGraph: {
      title: `${title} — HTML Docs`,
      description: `View and collaborate on "${title}" in HTML Docs.`,
      type: 'article',
      siteName: 'HTML Docs',
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} — HTML Docs`,
      description: `View and collaborate on "${title}" in HTML Docs.`,
      images: [ogImage],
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
  const isOwner = !!user?.id && document.owner_id === user.id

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

  // Decide whether to mount the editor in EDIT mode or read-only:
  //   • Owner / admin always edit.
  //   • Non-owner: edit only if share_can_edit is true on the doc
  //     AND visibility is non-private (the visibility checks above
  //     already gated whether we even reach here).
  //   • Otherwise: view-only.
  // The collaborator-invite path (per-user role assignment) is also
  // valid — but it's broken right now per user report. This boolean
  // is the simpler unblock for "let anyone with the link edit".
  const canEdit =
    isOwner ||
    isAdminViewer ||
    (document.share_can_edit === true && document.visibility !== 'private')

  // Signed-in non-owners (but not admins, who view for support) get the
  // doc added to their "Shared with me" dashboard section.
  const trackShare = !!user?.id && !isOwner && !isAdminViewer

  return (
    <>
      {trackShare && (
        <SharedDocAccessTracker documentId={document.id} method="link" />
      )}
      <DocumentViewer document={document} isShared={!canEdit} />
    </>
  )
}

import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentByShareCode } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { isAdmin } from '@/lib/auth/admin'

interface PageProps {
  params: Promise<{ code: string }>
}

/**
 * Clean short-share route — `/s/<share_code>`.
 *
 * The `share_code` stands in for the long `/d/<uuid>?token=<token>`
 * link: it resolves to a single document and the code itself is the
 * secret (knowing it grants the same access as the token). The old
 * `/d/<id>?token=...` links keep working unchanged — this is additive.
 */

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { code } = await params

  const document = await getDocumentByShareCode(code)

  if (!document || document.visibility === 'private') {
    return { title: 'Document — HTML Docs' }
  }

  const title = document.title || 'Untitled Document'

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

export default async function ShortShareDocumentPage({ params }: PageProps) {
  const { code } = await params

  const document = await getDocumentByShareCode(code)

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

  // Possessing a valid share_code is the proof-of-access for unlisted
  // docs (the code plays the role of share_token here) — no separate
  // `?token=` check needed. Private docs stay gated regardless of code:
  // a doc flipped back to private must stop being reachable even if an
  // old short link is still floating around.
  if (!isAdminViewer && !isOwner && document.visibility === 'private') {
    notFound()
  }

  // Mount the editor in EDIT mode or read-only — same rule as /d/<id>:
  //   • Owner / admin always edit.
  //   • Non-owner: edit only if share_can_edit is true AND the doc is
  //     non-private (the check above already gated private docs).
  //   • Otherwise: view-only.
  const canEdit =
    isOwner ||
    isAdminViewer ||
    (document.share_can_edit === true && document.visibility !== 'private')

  return <DocumentViewer document={document} isShared={!canEdit} />
}

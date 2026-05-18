import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { SharedDocAccessTracker } from '@/components/shared-doc-access-tracker'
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

  const ogImage = {
    url: `/api/og/${document.id}`,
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

export default async function ShortShareDocumentPage({ params }: PageProps) {
  const { code } = await params

  const document = await getDocumentByShareCode(code)

  if (!document) {
    notFound()
  }

  // Owner / admin detection. `auth.getUser()` round-trips to Supabase
  // Auth on every request — a real chunk of this page's latency. Share
  // links are overwhelmingly opened by signed-out recipients, so first
  // probe the cookie jar: no Supabase session cookie => definitely
  // anonymous => skip the network call entirely. Signed-in viewers
  // (owner support, admins) still pay the round-trip, which is correct.
  const cookieStore = await cookies()
  const hasSupabaseSession = cookieStore
    .getAll()
    .some((c) => c.name.startsWith('sb-') && c.name.includes('-auth-token'))

  let isAdminViewer = false
  let isOwner = false
  let userId: string | undefined
  if (hasSupabaseSession) {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    // Admins (per ADMIN_USER_EMAILS / ADMIN_USER_IDS) bypass visibility
    // checks entirely so they can support users on private docs.
    isAdminViewer = isAdmin(user)
    isOwner = !!user?.id && document.owner_id === user.id
    userId = user?.id
  }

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

  // Signed-in non-owners (but not admins, who view for support) get the
  // doc added to their "Shared with me" dashboard section.
  const trackShare = !!userId && !isOwner && !isAdminViewer

  return (
    <>
      {trackShare && (
        <SharedDocAccessTracker documentId={document.id} method="code" />
      )}
      <DocumentViewer document={document} isShared={!canEdit} />
    </>
  )
}

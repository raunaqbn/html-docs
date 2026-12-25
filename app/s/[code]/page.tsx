import { reviewEvent } from '@/lib/review-events'
import { ReviewFooter } from '@/components/review-footer'
import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies, headers } from 'next/headers'
import type { User } from '@supabase/supabase-js'
import { notFound } from 'next/navigation'
import { FileText, Lock } from 'lucide-react'
import { RequestAccessPage } from '@/components/request-access-page'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentByShareCode } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'
import { OG_IMAGE_VERSION } from '@/lib/og/constants'

// Print-edition PDF export (an in-page server action) runs an LLM
// re-typeset + headless-Chromium render that can take minutes; server
// actions inherit the hosting page's maxDuration. See
// lib/export/print-edition-pdf.ts.
export const maxDuration = 300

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

  if (!document) {
    return {
      title: 'Document — webdocs',
      robots: { index: false, follow: false, noarchive: true },
    }
  }

  // Having the share code IS the proof of access — even for private docs,
  // the share code is the secret, so we show proper OG tags here. This
  // lets link previews in WhatsApp / Slack / iMessage display the document
  // title and a visual preview instead of a generic fallback.
  const title = document.title || 'Untitled Document'

  const ogImage = {
    // `?v=` busts any CDN-cached broken fallback PNG so the fixed screenshot
    // path regenerates. Bump when the OG rendering changes materially.
    url: `/api/og/${document.id}?v=${OG_IMAGE_VERSION}`,
    width: 1200,
    height: 630,
    type: 'image/png',
    alt: `${title} — webdocs`,
  }

  return {
    title: `${title} — webdocs`,
    description: `View and collaborate on "${title}" in webdocs.`,
    robots: { index: false, follow: false, noarchive: true },
    openGraph: {
      title: `${title} — webdocs`,
      description: `View and collaborate on "${title}" in webdocs.`,
      type: 'article',
      siteName: 'webdocs',
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} — webdocs`,
      description: `View and collaborate on "${title}" in webdocs.`,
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
  let collaboratorRole: string | null = null
  let user: User | null = null

  if (hasSupabaseSession) {
    const supabase = await createClient()
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()
    user = authUser
    // Admins (per ADMIN_USER_EMAILS / ADMIN_USER_IDS) bypass visibility
    // checks entirely so they can support users on private docs.
    isAdminViewer = isAdmin(user)
    let workspaceIdentityDenied = false
    if (user && document.workspace_id && !isAdminViewer) {
      const adminClient = createAdminClient()
      const [workspaceAccess, membershipWithoutSso] = await Promise.all([
        effectiveWorkspaceAccessForDoc(
          adminClient,
          { workspace_id: document.workspace_id },
          {
            userId: user.id,
            email: user.email,
            ssoProviderId: ssoProviderId(user),
          },
        ),
        effectiveWorkspaceAccessForDoc(
          adminClient,
          { workspace_id: document.workspace_id },
          {
            userId: user.id,
            email: user.email,
            ssoProviderId: ssoProviderId(user),
            allowServiceCredential: true,
          },
        ),
      ])
      workspaceIdentityDenied =
        membershipWithoutSso.canView && !workspaceAccess.canView
    }
    isOwner =
      !workspaceIdentityDenied && !!user?.id && document.owner_id === user.id

    // Look up collaborator role — gates private-doc access AND
    // determines edit permissions for invited collaborators.
    if (user && !isOwner && !isAdminViewer && !workspaceIdentityDenied) {
      const adminClient = createAdminClient()
      // Check by user_id first
      let { data: collab } = await adminClient
        .from('document_collaborators')
        .select('role')
        .eq('document_id', document.id)
        .eq('user_id', user.id)
        .maybeSingle()
      // Fall back to email match (for pre-signup invites)
      if (!collab && user.email) {
        const { data: emailCollab } = await adminClient
          .from('document_collaborators')
          .select('role')
          .eq('document_id', document.id)
          .eq('email', user.email)
          .maybeSingle()
        collab = emailCollab
      }
      collaboratorRole = collab?.role ?? null

      // Cascade: fall back to shared-workspace membership (org-scoped docs).
      // workspace_id fetched locally to avoid depending on the doc select/type.
      if (!collaboratorRole) {
        const { data: wsDoc } = await adminClient
          .from('documents')
          .select('workspace_id')
          .eq('id', document.id)
          .maybeSingle()
        if (wsDoc?.workspace_id) {
          const wa = await effectiveWorkspaceAccessForDoc(
            adminClient,
            { workspace_id: wsDoc.workspace_id },
            {
              userId: user.id,
              email: user.email ?? null,
              ssoProviderId: ssoProviderId(user),
            },
          )
          if (wa.canEdit) collaboratorRole = 'editor'
          else if (wa.canView) collaboratorRole = 'viewer'
        }
      }
    }
  }

  // Possessing a valid share_code is the proof-of-access for unlisted
  // docs (the code plays the role of share_token here) — no separate
  // `?token=` check needed. Private docs are gated to the owner and
  // invited collaborators only — a doc flipped back to private must
  // stop being reachable even if an old short link is still floating
  // around.
  if (!isAdminViewer && !isOwner && document.visibility === 'private') {
    if (!user || !collaboratorRole) {
      // Show Request Access page — either sign-in prompt (if not
      // logged in) or the request form (if logged in but not invited).
      let ownerName: string | null = null
      if (document.owner_id) {
        const adminClient = createAdminClient()
        const { data: ownerProfile } = await adminClient
          .from('users')
          .select('display_name, email')
          .eq('id', document.owner_id)
          .maybeSingle()
        ownerName =
          ownerProfile?.display_name ||
          ownerProfile?.email?.split('@')[0] ||
          null
      }
      return (
        <RequestAccessPage
          documentId={document.id}
          documentTitle={document.title}
          ownerName={ownerName}
          user={user ? { id: user.id, email: user.email ?? null } : null}
          returnUrl={`/s/${code}`}
        />
      )
    }
  }

  // Mount the editor in EDIT mode or read-only:
  //   • Owner / admin always edit.
  //   • Collaborator with 'editor' or 'admin' role can edit.
  //   • Non-owner: edit only if share_can_edit is true AND the doc is
  //     non-private.
  //   • Otherwise: view-only.
  const isCollaboratorEditor =
    collaboratorRole === 'editor' || collaboratorRole === 'admin'
  const canEdit =
    isOwner ||
    isAdminViewer ||
    isCollaboratorEditor ||
    (document.share_can_edit === true && document.visibility !== 'private')

  const requestHeaders = await headers()
  if (!isOwner && !isAdminViewer && document.visibility !== 'private' &&
      !requestHeaders.has('next-router-prefetch') && requestHeaders.get('purpose') !== 'prefetch') {
    reviewEvent('document_viewed')
  }

  // Saving the doc to a viewer's "Shared with me" is handled in the
  // editor via the exit prompt — see DocumentViewer.
  return (
    <DocumentViewer
      document={document}
      isShared={!canEdit}
      reviewFooter={<ReviewFooter document={document} canEdit={canEdit} />}
    />
  )
}

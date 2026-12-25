import { headers } from 'next/headers'
import { reviewEvent } from '@/lib/review-events'
import { ReviewFooter } from '@/components/review-footer'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FileText, Lock } from 'lucide-react'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentCached } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'
import { RequestAccessPage } from '@/components/request-access-page'
import { effectiveFolderAccessForDoc } from '@/lib/access/folder-access'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'
import { OG_IMAGE_VERSION } from '@/lib/og/constants'

// Print-edition PDF export (an in-page server action) runs an LLM
// re-typeset + headless-Chromium render that can take minutes; server
// actions inherit the hosting page's maxDuration. See
// lib/export/print-edition-pdf.ts.
export const maxDuration = 300

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ token?: string }>
}

/**
 * Generate OpenGraph / Twitter metadata so shared links show the doc title
 * and a description in previews (Slack, iMessage, Twitter, etc.).
 */
export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { id } = await params
  const { token } = await searchParams

  // Admin client so link-unfurler bots (no auth cookies) can still
  // resolve the document. The OG image route uses admin too.
  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('documents')
    .select('title, visibility, share_token')
    .eq('id', id)
    .single()

  // Strictly private with no share token AND no token in the URL →
  // generic fallback so we don't leak the title. But if a ?token= is
  // present (the user shared the link), show proper OG tags.
  if (!doc) {
    return {
      title: 'Document — webdocs',
      robots: { index: false, follow: false, noarchive: true },
    }
  }

  const isAccessible =
    doc.visibility !== 'private' ||
    (token && doc.share_token && token === doc.share_token)

  if (!isAccessible) {
    return {
      title: 'Document — webdocs',
      robots: { index: false, follow: false, noarchive: true },
    }
  }

  const title = doc.title || 'Untitled Document'

  const ogImage = {
    url: `/api/og/${id}?v=${OG_IMAGE_VERSION}`,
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

export default async function SharedDocumentPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { token } = await searchParams

  // Cached read path (60s ISR + tag-based invalidation). Uses the
  // admin client internally so it's user-agnostic and CDN-friendly;
  // we still apply the visibility / token checks below before
  // rendering, so no private doc ever leaks.
  // Run doc fetch + auth in parallel to cut ~200ms of waterfall.
  const supabase = await createClient()
  const [document, { data: { user } }] = await Promise.all([
    getDocumentCached(id),
    supabase.auth.getUser(),
  ])

  if (!document) {
    notFound()
  }

  const isAdminViewer = isAdmin(user)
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
  const isOwner =
    !workspaceIdentityDenied && !!user?.id && document.owner_id === user.id

  // Look up collaborator role if the user is logged in and not the owner.
  // This serves double duty: gating access to private docs AND determining
  // edit permissions for all docs (private, unlisted, public).
  let collaboratorRole: string | null = null
  if (user && !isOwner && !isAdminViewer && !workspaceIdentityDenied) {
    const adminClient = createAdminClient()
    // Check by user_id first
    let { data: collab } = await adminClient
      .from('document_collaborators')
      .select('role')
      .eq('document_id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    // Fall back to email match (for pre-signup invites)
    if (!collab && user.email) {
      const { data: emailCollab } = await adminClient
        .from('document_collaborators')
        .select('role')
        .eq('document_id', id)
        .eq('email', user.email)
        .maybeSingle()
      collab = emailCollab
    }
    collaboratorRole = collab?.role ?? null

    // Cascade: fall back to a role inherited from a shared folder chain.
    if (!collaboratorRole && document.folder_id) {
      const fa = await effectiveFolderAccessForDoc(
        adminClient,
        { folder_id: document.folder_id },
        { userId: user.id, email: user.email ?? null, token },
      )
      if (fa.folderRole) collaboratorRole = fa.folderRole
      else if (fa.canEdit) collaboratorRole = 'editor'
      else if (fa.canView) collaboratorRole = 'viewer'
    }

    // Cascade: fall back to shared-workspace membership (org-scoped docs).
    // workspace_id is fetched locally to avoid depending on the cached doc
    // select / the shared Document type.
    if (!collaboratorRole) {
      const { data: wsDoc } = await adminClient
        .from('documents')
        .select('workspace_id')
        .eq('id', id)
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

  if (!isAdminViewer) {
    // For unlisted documents, verify the token
    if (document.visibility === 'unlisted' && document.share_token) {
      if (token !== document.share_token) {
        notFound()
      }
    }

    // For private documents, allow access only if the user is the owner
    // or a collaborator (viewer or editor).
    if (document.visibility === 'private' && !isOwner) {
      // Look up the owner's display name for the access-denied page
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

      const currentPath = token
        ? `/d/${id}?token=${encodeURIComponent(token)}`
        : `/d/${id}`

      if (!user || !collaboratorRole) {
        // Show the Request Access page — either sign-in prompt (if not
        // logged in) or the request form (if logged in but not a collaborator).
        return (
          <RequestAccessPage
            documentId={id}
            documentTitle={document.title}
            ownerName={ownerName}
            user={user ? { id: user.id, email: user.email ?? null } : null}
            returnUrl={currentPath}
          />
        )
      }
    }
  }

  // Decide whether to mount the editor in EDIT mode or read-only:
  //   • Owner / admin always edit.
  //   • Collaborator with 'editor' or 'admin' role can edit.
  //   • Non-owner: edit only if share_can_edit is true on the doc
  //     AND visibility is non-private.
  //   • Otherwise: view-only.
  const isCollaboratorEditor =
    collaboratorRole === 'editor' || collaboratorRole === 'admin'
  const canEdit =
    isOwner ||
    isAdminViewer ||
    isCollaboratorEditor ||
    (document.share_can_edit === true &&
      document.visibility !== 'private' &&
      (document.editor_engine !== 'structured' || Boolean(user) || Boolean(token)))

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

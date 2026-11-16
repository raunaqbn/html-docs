import { notFound, redirect } from 'next/navigation'
import { DocumentViewer } from '@/components/document-viewer'
import { claimDocument } from '@/lib/actions/documents'
import { loadDocumentSnapshot } from '@/lib/document-loader'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { RequestAccessPage } from '@/components/request-access-page'
import { effectiveFolderAccessForDoc } from '@/lib/access/folder-access'
import { effectiveWorkspaceAccessForDoc } from '@/lib/access/workspace-access'
import { resolveDocumentRealtimeAccess } from '@/lib/access/document-access'
import { isAdmin, ssoProviderId } from '@/lib/auth/admin'

// Print-edition PDF export (an in-page server action) runs an LLM
// re-typeset + headless-Chromium render that can take minutes; server
// actions inherit the hosting page's maxDuration. See
// lib/export/print-edition-pdf.ts.
export const maxDuration = 300

// Always re-render on request. Combined with `window.location.reload()`
// after structural mutations, this guarantees the client never sees a
// stale doc — the prior failure mode was: delete a region, the DB
// updated, but the client kept showing the deleted region forever
// (because React state and the server-cached page diverged), and any
// follow-up action failed with "region not found" until a manual reload.
export const dynamic = 'force-dynamic'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ claim?: string }>
}

export default async function DocumentPage({ params, searchParams }: PageProps) {
  const [{ id }, { claim }] = await Promise.all([params, searchParams])

  // Run auth + doc fetch in parallel. Middleware already refreshed the
  // session, so these can safely overlap.
  //
  // The doc is read uncached on purpose. `getDocumentCached` serves the
  // previous snapshot while it revalidates in the background, and typing
  // saves don't invalidate it at all — and DocumentViewer keeps whatever it
  // was mounted with — so the editor would open missing recent content that
  // Present / PDF (which read the DB directly) already show.
  const supabase = await createClient()
  const [{ data: { user } }, document] = await Promise.all([
    supabase.auth.getUser(),
    loadDocumentSnapshot(id),
  ])

  // Anonymous users who saved a doc, then signed in / signed up, are bounced
  // back here with `?claim=true`. Transfer ownership before rendering so the
  // doc immediately shows up on their dashboard, then drop the query param so
  // a refresh doesn't keep re-running this.
  if (claim === 'true') {
    if (!user) {
      redirect(`/auth/login?redirect=${encodeURIComponent(`/documents/${id}?claim=true`)}`)
    }
    await claimDocument(id)
    redirect(`/documents/${id}`)
  }

  if (!document) {
    notFound()
  }

  // If not signed in and doc has an owner, require auth
  if (!user && document.owner_id !== null) {
    redirect(`/auth/login?redirect=${encodeURIComponent(`/documents/${id}`)}`)
  }

  const isOwner = !!user?.id && document.owner_id === user.id
  if (user && document.workspace_id && !isAdmin(user)) {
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
    if (membershipWithoutSso.canView && !workspaceAccess.canView) {
      redirect(
        `/auth/login?redirect=${encodeURIComponent(`/documents/${id}`)}&sso=required`,
      )
    }
  }

  // For private docs, check if the user is an invited collaborator
  if (document.visibility === 'private' && !isOwner) {
    if (!user) {
      redirect(`/auth/login?redirect=${encodeURIComponent(`/documents/${id}`)}`)
    }
    // Check collaborator access
    const adminClient = createAdminClient()
    let { data: collab } = await adminClient
      .from('document_collaborators')
      .select('role')
      .eq('document_id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (!collab && user.email) {
      const { data: emailCollab } = await adminClient
        .from('document_collaborators')
        .select('role')
        .eq('document_id', id)
        .eq('email', user.email)
        .maybeSingle()
      collab = emailCollab
    }
    // Cascade: if the doc lives in a folder shared with this user (folder
    // owner / collaborator / link), that grants access too.
    let folderGrantsAccess = false
    if (!collab && document.folder_id) {
      const fa = await effectiveFolderAccessForDoc(
        adminClient,
        { folder_id: document.folder_id },
        { userId: user.id, email: user.email ?? null },
      )
      folderGrantsAccess = fa.canView
    }
    // Cascade: shared-workspace membership also grants access (org-scoped docs).
    let workspaceGrantsAccess = false
    if (!collab && !folderGrantsAccess) {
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
        workspaceGrantsAccess = wa.canView
      }
    }
    // A tab inherits the root document's sharing boundary. This also repairs
    // older tab rows that were created before owner/visibility inheritance.
    let tabRootGrantsAccess = false
    if (!collab && !folderGrantsAccess && !workspaceGrantsAccess) {
      const inherited = await resolveDocumentRealtimeAccess(adminClient, id, {
        userId: user.id,
        email: user.email,
        isSystemAdmin: isAdmin(user),
        ssoProviderId: ssoProviderId(user),
      })
      tabRootGrantsAccess = inherited.canView
    }
    if (
      !collab &&
      !folderGrantsAccess &&
      !workspaceGrantsAccess &&
      !tabRootGrantsAccess
    ) {
      // Show Request Access page instead of 404
      let ownerName: string | null = null
      if (document.owner_id) {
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
          documentId={id}
          documentTitle={document.title}
          ownerName={ownerName}
          user={{ id: user.id, email: user.email ?? null }}
          returnUrl={`/documents/${id}`}
        />
      )
    }
  }

  return <DocumentViewer document={document} />
}

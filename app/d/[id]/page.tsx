import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FileText, Lock } from 'lucide-react'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentCached } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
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

  // Look up collaborator role if the user is logged in and not the owner.
  // This serves double duty: gating access to private docs AND determining
  // edit permissions for all docs (private, unlisted, public).
  let collaboratorRole: string | null = null
  if (user && !isOwner && !isAdminViewer) {
    const adminClient = createAdminClient()
    // Check by user_id first
    let { data: collab, error: collabErr } = await adminClient
      .from('document_collaborators')
      .select('role')
      .eq('document_id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    console.error('[SHARE-DEBUG] user_id lookup:', { docId: id, userId: user.id, email: user.email, collab, collabErr: collabErr?.message })
    // Fall back to email match (for pre-signup invites)
    if (!collab && user.email) {
      const { data: emailCollab, error: emailErr } = await adminClient
        .from('document_collaborators')
        .select('role')
        .eq('document_id', id)
        .eq('email', user.email)
        .maybeSingle()
      console.error('[SHARE-DEBUG] email lookup:', { docId: id, email: user.email, emailCollab, emailErr: emailErr?.message })
      collab = emailCollab
    }
    collaboratorRole = collab?.role ?? null
    // Also dump all collaborators for this doc to see what's actually in the table
    const { data: allCollabs } = await adminClient
      .from('document_collaborators')
      .select('id, email, role, user_id')
      .eq('document_id', id)
    console.error('[SHARE-DEBUG] all collaborators for doc:', allCollabs)
  }
  console.error('[SHARE-DEBUG] final:', { visibility: document.visibility, isOwner, isAdmin: isAdminViewer, collaboratorRole })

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
      if (!user) {
        // Not signed in — show a sign-in prompt instead of 404 so the
        // invited collaborator knows they need to authenticate.
        const currentPath = token
          ? `/d/${id}?token=${encodeURIComponent(token)}`
          : `/d/${id}`
        return <AccessRequired redirectPath={currentPath} />
      }
      if (!collaboratorRole) {
        notFound()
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
    (document.share_can_edit === true && document.visibility !== 'private')

  // Saving the doc to a viewer's "Shared with me" is handled in the
  // editor via the exit prompt — see DocumentViewer.
  return <DocumentViewer document={document} isShared={!canEdit} />
}

/* ── Sign-in prompt for unauthenticated visitors on private docs ── */

function AccessRequired({ redirectPath }: { redirectPath: string }) {
  const loginUrl = `/auth/login?redirect=${encodeURIComponent(redirectPath)}`
  return (
    <main className="min-h-screen bg-background flex flex-col">
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <FileText className="size-5 text-accent" />
            <span className="font-semibold">HTML Docs</span>
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-accent/10">
            <Lock className="size-6 text-accent" />
          </div>
          <h1 className="text-xl font-serif font-semibold mb-2">
            Sign in to access this document
          </h1>
          <p className="text-muted-foreground text-sm mb-8">
            This document is private. Sign in with the email you were
            invited with to view it.
          </p>
          <Link
            href={loginUrl}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-accent-foreground hover:bg-accent/90 transition-colors text-sm font-medium"
          >
            Sign in
          </Link>
        </div>
      </div>
    </main>
  )
}

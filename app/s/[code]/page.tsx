import type { Metadata } from 'next'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { FileText, Lock } from 'lucide-react'
import { DocumentViewer } from '@/components/document-viewer'
import { getDocumentByShareCode } from '@/lib/actions/documents'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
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
  let collaboratorRole: string | null = null
  let user: { id: string; email?: string | null | undefined } | null = null

  if (hasSupabaseSession) {
    const supabase = await createClient()
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser()
    user = authUser
    // Admins (per ADMIN_USER_EMAILS / ADMIN_USER_IDS) bypass visibility
    // checks entirely so they can support users on private docs.
    isAdminViewer = isAdmin(user)
    isOwner = !!user?.id && document.owner_id === user.id

    // Look up collaborator role — gates private-doc access AND
    // determines edit permissions for invited collaborators.
    if (user && !isOwner && !isAdminViewer) {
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
      // If the user isn't signed in at all, show a sign-in prompt
      // instead of 404 so invited collaborators know what to do.
      if (!hasSupabaseSession) {
        return <AccessRequired redirectPath={`/s/${code}`} />
      }
      notFound()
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

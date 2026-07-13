import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceBySlug, listWorkspaceDocuments } from '@/lib/actions/workspaces'
import { UserMenu } from '@/components/user-menu'
import { WorkspaceHome } from '@/components/workspace-home'

/**
 * Workspace home — the shared "context" view: every doc in the workspace plus
 * an "Ask this workspace" agentic search box. Membership-gated; non-members 404.
 */
export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect(`/auth/login?redirect=${encodeURIComponent(`/workspaces/${slug}`)}`)
  }

  const ctx = await getWorkspaceBySlug(slug)
  if (!ctx) notFound()
  const documents = await listWorkspaceDocuments(ctx.workspace.id)

  return (
    <main className="min-h-screen bg-background">
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto max-w-5xl px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/documents" className="flex items-center gap-2 min-w-0">
            <FileText className="size-5 text-accent shrink-0" />
            <span className="font-semibold truncate">HTML Docs</span>
          </Link>
          <nav className="flex items-center shrink-0">
            <UserMenu />
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-4 sm:px-8 py-8">
        <WorkspaceHome
          workspace={ctx.workspace}
          role={ctx.role}
          documents={documents}
        />
      </section>
    </main>
  )
}

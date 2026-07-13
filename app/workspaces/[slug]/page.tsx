import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getWorkspaceBySlug, listWorkspaceDocuments } from '@/lib/actions/workspaces'
import { WorkspaceHome } from '@/components/workspace-home'
import { AppNav } from '@/components/app-nav'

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
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" />

      <div className="flex-1 overflow-y-auto">
        <section className="mx-auto max-w-6xl px-6 sm:px-8 py-8">
          <WorkspaceHome
            workspace={ctx.workspace}
            role={ctx.role}
            documents={documents}
          />
        </section>
      </div>
    </main>
  )
}

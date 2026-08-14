import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import {
  getWorkspaceBySlug,
  listWorkspaceDocuments,
  listWorkspaceMembers,
  getWorkspaceSearchStatus,
  listWorkspaceAskHistory,
} from '@/lib/actions/workspaces'
import { DocumentsList } from '@/components/documents-list'
import { HeroSection } from '@/components/dashboard/hero-section'
import { WorkspaceSidebar } from '@/components/workspace-sidebar'
import { WorkspaceSearch } from '@/components/workspace-search'
import { AppNav } from '@/components/app-nav'

/**
 * Workspace home — mirrors the /documents dashboard layout exactly.
 * Same AppNav, same sidebar (workspace-flavored), same HeroSection +
 * DocumentsList — just scoped to docs in the workspace.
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

  const [documents, members, searchStatus, askHistory] = await Promise.all([
    listWorkspaceDocuments(ctx.workspace.id),
    listWorkspaceMembers(ctx.workspace.id),
    getWorkspaceSearchStatus(ctx.workspace.id),
    listWorkspaceAskHistory(ctx.workspace.id),
  ])

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" activeWorkspaceSlug={ctx.workspace.slug} />

      <div className="flex flex-1 min-h-0">
        <WorkspaceSidebar
          workspace={ctx.workspace}
          role={ctx.role}
          members={members}
          docCount={documents.length}
        />

        <div className="flex-1 overflow-y-auto">
          <HeroSection workspaceId={ctx.workspace.id} />

          <section
            className="mx-auto max-w-6xl px-6 sm:px-8 py-8 border-t space-y-8"
            style={{ borderColor: 'var(--border)' }}
          >
            <WorkspaceSearch
              workspace={ctx.workspace}
              initialStatus={searchStatus}
              initialHistory={askHistory}
            />
            <DocumentsList
              initialDocuments={documents}
              enableMove
              workspaceId={ctx.workspace.id}
              eyebrow="Workspace docs"
            />
          </section>
        </div>
      </div>
    </main>
  )
}

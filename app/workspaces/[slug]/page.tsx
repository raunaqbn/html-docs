import { notFound, redirect } from 'next/navigation'
import { getWorkspacePageData } from '@/lib/actions/workspaces'
import { getCachedUser } from '@/lib/supabase/current-user'
import { WorkspacePageShell } from '@/components/workspace-page-shell'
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
  const user = await getCachedUser()
  if (!user) {
    redirect(`/auth/login?redirect=${encodeURIComponent(`/workspaces/${slug}`)}`)
  }

  const data = await getWorkspacePageData(slug)
  if (!data) notFound()

  return (
    <main className="min-h-screen bg-background flex flex-col">
      <AppNav active="documents" activeWorkspaceSlug={data.workspace.slug} />
      <WorkspacePageShell
        initialWorkspace={data.workspace}
        role={data.role}
        documents={data.documents}
        members={data.members}
        currentUserId={user.id}
      />
    </main>
  )
}

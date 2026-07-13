import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { listMyWorkspaces, canUseWorkspaces } from '@/lib/actions/workspaces'
import { UserMenu } from '@/components/user-menu'
import { WorkspacesManager } from '@/components/settings/workspaces-manager'

export const metadata = {
  title: 'Workspaces',
  description: 'Create and manage shared team workspaces',
}

/**
 * Settings → Workspaces. Create a shared workspace (Business plan), invite
 * members, add verified domains, and copy the agentic search endpoint. This is
 * the opt-in entry point — solo users never need to visit it.
 */
export default async function WorkspacesPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const [workspaces, canCreate] = await Promise.all([
    listMyWorkspaces(),
    canUseWorkspaces(),
  ])

  return (
    <main className="min-h-screen bg-background">
      <header
        className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="mx-auto max-w-4xl px-4 sm:px-8 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/documents" className="flex items-center gap-2 min-w-0">
            <FileText className="size-5 text-accent shrink-0" />
            <span className="font-semibold truncate">HTML Docs</span>
          </Link>
          <nav className="flex items-center shrink-0">
            <UserMenu />
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-4 sm:px-8 py-10">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Workspaces</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            A workspace is a shared collection of docs your whole team can open
            and search — including via agents (API / MCP). Your personal docs stay
            private and separate.
          </p>
        </div>
        <WorkspacesManager initialWorkspaces={workspaces} canCreate={canCreate} />
      </section>
    </main>
  )
}

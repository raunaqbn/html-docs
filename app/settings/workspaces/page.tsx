import { redirect } from 'next/navigation'
import { Building2, ShieldCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { listMyWorkspaces, canUseWorkspaces } from '@/lib/actions/workspaces'
import { WorkspacesManager } from '@/components/settings/workspaces-manager'

export const metadata = {
  title: 'Workspaces',
  description: 'Create and manage shared team workspaces',
}

/**
 * Settings → Workspaces. Create a shared workspace (Pro plan), invite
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
    <section className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="mb-8 grid gap-6 border-b border-border pb-8 lg:grid-cols-[1fr_auto] lg:items-end">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Building2 className="size-4" />
            Company administration
          </div>
          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.025em]">
            Workspace setup
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
            Onboard employees into a governed company workspace. Configure
            roles, verified domains, SAML SSO, and the rules for sharing
            documents outside the company.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-xs font-semibold">
          <ShieldCheck className="size-4" />
          Personal documents remain separate
        </div>
      </div>
      <WorkspacesManager initialWorkspaces={workspaces} canCreate={canCreate} />
    </section>
  )
}

import { redirect } from 'next/navigation'
import Link from 'next/link'
import { FileText } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { listAgentKeys } from '@/lib/actions/agent-keys'
import { UserMenu } from '@/components/user-menu'
import { ApiKeysManager } from '@/components/settings/api-keys-manager'

export const metadata = {
  title: 'API Keys',
  description: 'Manage agent API keys for the HTML Docs collaboration API',
}

/**
 * Settings → API keys. Lets a user mint, view, and revoke account-level
 * agent API keys for the v1 collaboration API.
 */
export default async function ApiKeysPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/auth/login')
  }

  const keys = await listAgentKeys()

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
          <h1 className="text-2xl font-semibold">Agent API keys</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Keys let AI agents read, edit, comment on, and version your
            documents through the collaboration API. Treat a key like a
            password — it acts on every document you own.
          </p>
        </div>
        <ApiKeysManager initialKeys={keys} />
      </section>
    </main>
  )
}

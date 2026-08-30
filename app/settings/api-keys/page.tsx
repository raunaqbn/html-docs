import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listAgentKeys } from '@/lib/actions/agent-keys'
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
    <section className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="mb-6">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">
          Agent API keys
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Keys let AI agents read, edit, comment on, and version your documents
          through the collaboration API. Treat a key like a password — it acts
          on every document you own.
        </p>
      </div>
      <ApiKeysManager initialKeys={keys} />
    </section>
  )
}

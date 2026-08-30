import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { UserMenu } from '@/components/user-menu'
import { IntegrationsManager } from '@/components/settings/integrations-manager'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

export const metadata = {
  title: 'Integrations',
  description: 'Connect HTML Docs to AI assistants and meeting-note tools.',
}

export default async function IntegrationsPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect('/auth/login')
  const admin = createAdminClient()
  const { data: connections } = await admin
    .from('integration_connections')
    .select('provider, external_account_email')
    .eq('user_id', data.user.id)
    .is('revoked_at', null)
  const granolaConnected = connections?.some((row) => row.provider === 'granola') || false
  const zoomRow = connections?.find((row) => row.provider === 'zoom')
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || 'https://www.html-docs.com'

  return (
    <main className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3 sm:px-8 sm:py-4">
          <HtmlDocsLogo href="/documents" size="sm" />
          <UserMenu />
        </div>
      </header>
      <section className="mx-auto max-w-3xl px-4 py-8 sm:px-8 sm:py-12">
        <h1 className="text-2xl font-semibold">Integrations</h1>
        <p className="mb-8 mt-1 max-w-xl text-sm text-muted-foreground">Connect the tools you already use to HTML Docs.</p>
        <IntegrationsManager
          mcpUrl={`${appUrl}/mcp`}
          granolaConnected={granolaConnected}
          zoomConnection={zoomRow ? { email: zoomRow.external_account_email } : null}
          granolaConfigured={Boolean(process.env.INTEGRATION_ENCRYPTION_KEY)}
          zoomConfigured={Boolean(process.env.INTEGRATION_ENCRYPTION_KEY && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET)}
        />
      </section>
    </main>
  )
}

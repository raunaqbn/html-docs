import Link from 'next/link'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

export const metadata = { title: 'Support — HTML Docs' }

export default function SupportPage() {
  return (
    <main className="min-h-screen bg-background">
      <AppNav />
      <section className="mx-auto max-w-4xl px-6 py-16 sm:px-8">
        <p className="eyebrow">Help</p>
        <h1 className="mt-2 font-sans text-3xl font-semibold tracking-[-0.03em]">HTML Docs support</h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Help with documents, connectors, meeting imports, account access, privacy, or security.</p>
        <p className="mt-3 max-w-2xl text-sm text-muted-foreground">We acknowledge support and privacy requests within two business days. Include the affected account email and do not send passwords, API keys, or OAuth tokens.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          <a href="mailto:raunaq.naidu@gmail.com" className="rounded-xl border bg-card p-6 hover:bg-muted/40" style={{ borderColor: 'var(--border)' }}><h2 className="font-semibold">Email support</h2><p className="mt-2 text-sm text-muted-foreground">raunaq.naidu@gmail.com</p></a>
          <Link href="/developers#mcp-server" className="rounded-xl border bg-card p-6 hover:bg-muted/40" style={{ borderColor: 'var(--border)' }}><h2 className="font-semibold">Connector setup</h2><p className="mt-2 text-sm text-muted-foreground">Claude, ChatGPT, Codex, OAuth, and MCP instructions.</p></Link>
          <Link href="/security" className="rounded-xl border bg-card p-6 hover:bg-muted/40" style={{ borderColor: 'var(--border)' }}><h2 className="font-semibold">Security</h2><p className="mt-2 text-sm text-muted-foreground">Architecture and responsible disclosure information.</p></Link>
          <Link href="/settings/integrations" className="rounded-xl border bg-card p-6 hover:bg-muted/40" style={{ borderColor: 'var(--border)' }}><h2 className="font-semibold">Manage integrations</h2><p className="mt-2 text-sm text-muted-foreground">Connect or revoke Granola, Zoom, and AI clients.</p></Link>
        </div>
      </section>
      <SiteFooter />
    </main>
  )
}

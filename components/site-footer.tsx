import Link from 'next/link'

/**
 * Shared marketing footer. Create, Slides, Artifacts, Developers, and
 * Pricing live here (not in AppNav) — the primary nav stays to Convert
 * so it doesn't grow every time a new surface ships. Signed-in users
 * also reach Developers/Pricing from the user menu.
 */
export function SiteFooter() {
  return (
    <footer className="border-t" style={{ borderColor: 'var(--border)' }}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-sm text-muted-foreground sm:px-8">
        <span className="font-semibold text-foreground">HTML Docs</span>
        <Link href="/create" className="hover:text-foreground">Create</Link>
        <Link href="/convert" className="hover:text-foreground">Convert</Link>
        <Link href="/slides" className="hover:text-foreground">Slides</Link>
        <Link href="/artifacts" className="hover:text-foreground">Artifacts</Link>
        <Link href="/plugins" className="hover:text-foreground">Plugins</Link>
        <Link href="/agents" className="hover:text-foreground">Agent skill</Link>
        <Link href="/showcase" className="hover:text-foreground">Showcase</Link>
        <Link href="/blog" className="hover:text-foreground">Blog</Link>
        <Link href="/customers" className="hover:text-foreground">Customer stories</Link>
        <Link href="/faq" className="hover:text-foreground">FAQ</Link>
        <Link href="/guides" className="hover:text-foreground">Guides</Link>
        <Link href="/security" className="hover:text-foreground">Security</Link>
        <Link href="/developers" className="hover:text-foreground">Developers</Link>
        <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
        <Link href="/enterprise" className="hover:text-foreground">Enterprise</Link>
        <Link href="/support" className="hover:text-foreground">Support</Link>
        <Link href="/data-privacy" className="hover:text-foreground">Data privacy</Link>
        <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
        <Link href="/terms" className="hover:text-foreground">Terms</Link>
        <a href="/llms.txt" className="hover:text-foreground">llms.txt</a>
        <a href="/api/v1/help" className="ml-auto hover:text-foreground">API reference · v1</a>
      </div>
    </footer>
  )
}

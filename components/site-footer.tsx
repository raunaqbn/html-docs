import Link from 'next/link'

/** Shared public footer. Secondary pages stay discoverable without becoming the interface. */
export function SiteFooter() {
  return (
    <footer className="border-t border-foreground/10">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-5 py-6 text-xs text-muted-foreground sm:px-8">
        <span>© {new Date().getFullYear()} HTML Docs</span>
        <Link href="/plugins" className="hover:text-foreground">Install</Link>
        <Link href="/support" className="hover:text-foreground">Support</Link>
        <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
        <Link href="/terms" className="hover:text-foreground">Terms</Link>
        <Link href="/developers" className="ml-auto hover:text-foreground">API</Link>
      </div>
    </footer>
  )
}

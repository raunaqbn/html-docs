import Link from 'next/link'
import { AppNav } from '@/components/app-nav'
import { SiteFooter } from '@/components/site-footer'

export function LegalPage({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <main className="min-h-screen bg-background">
      <AppNav />
      <article className="mx-auto max-w-3xl px-6 py-16 sm:px-8">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-2 font-sans text-3xl font-semibold tracking-[-0.03em]">{title}</h1>
        <p className="mt-4 text-lg text-muted-foreground">{description}</p>
        <p className="mt-3 text-xs text-muted-foreground">Effective August 14, 2026</p>
        <div className="prose prose-neutral mt-10 max-w-none dark:prose-invert prose-headings:font-serif prose-a:text-accent">
          {children}
        </div>
        <p className="mt-12 text-sm text-muted-foreground">Questions? <Link href="/support">Contact support</Link>.</p>
      </article>
      <SiteFooter />
    </main>
  )
}

import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { AdminTabs } from '@/components/admin/admin-tabs'
import { isAdmin } from '@/lib/auth/admin'
import { HtmlDocsLogo } from '@/components/html-docs-logo'

export const metadata = {
  robots: { index: false, follow: false },
}

export const dynamic = 'force-dynamic'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!isAdmin(user)) {
    notFound()
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="mx-auto max-w-6xl px-8 py-4 flex items-center justify-between">
          <HtmlDocsLogo href="/documents" size="sm" />
          <div className="flex items-center gap-3">
            <Link
              href="/documents"
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal"
            >
              Library
            </Link>
            <span className="hidden sm:block text-sm text-muted-foreground">
              {user?.email}
            </span>
            <span className="px-3 py-1 rounded-full bg-accent-soft text-accent text-xs font-medium uppercase tracking-wide">
              Admin
            </span>
          </div>
        </div>
      </header>

      {/* Tab navigation (client component for active-tab highlighting) */}
      <AdminTabs />

      {/* Page content */}
      <main className="mx-auto max-w-6xl px-8 py-10">
        {children}
      </main>
    </div>
  )
}

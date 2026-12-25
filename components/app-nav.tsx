'use client'

import Link from 'next/link'
import { useAuth } from '@/lib/auth-context'
import { UserMenu } from '@/components/user-menu'
import { NotificationBell } from '@/components/notification-bell'
import { HtmlDocsLogo } from '@/components/html-docs-logo'
import { MobileNav } from '@/components/mobile-nav'
import { WorkspaceSwitcher } from '@/components/workspace-switcher'
import {
  DocumentsLibrarySearch,
  useDocumentsLibrary,
} from '@/components/dashboard/documents-library-context'

export type AppNavKey =
  | 'create'
  | 'convert'
  | 'blog'
  | 'customers'
  | 'slides'
  | 'artifacts'
  | 'plugins'
  | 'developers'
  | 'pricing'
  | 'chat'
  | 'documents'

const links: { key: AppNavKey; href: string; label: string }[] = [
  { key: 'plugins', href: '/plugins', label: 'Install' },
  { key: 'developers', href: '/developers', label: 'Developers' },
  { key: 'pricing', href: '/pricing', label: 'Pricing' },
]

const focus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'

const headerClassName =
  'sticky top-0 z-40 border-b border-foreground/10 bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85'

const headerGridClassName =
  'grid h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 sm:px-8 lg:grid-cols-[minmax(15rem,1fr)_minmax(18rem,32rem)_minmax(15rem,1fr)] lg:gap-x-4'

/** A deliberately quiet header for every public webdocs surface. */
export function AppNav({
  active,
  activeWorkspaceSlug,
  workspace = false,
}: {
  active?: AppNavKey
  activeWorkspaceSlug?: string
  /**
   * Force the authenticated workspace shell before client auth has hydrated.
   * Auth-gated layouts (settings, for example) use this to avoid briefly
   * rendering the public navigation on first paint.
   */
  workspace?: boolean
}) {
  const { user } = useAuth()
  const documentsLibrary = useDocumentsLibrary()
  const workspaceMode = workspace || Boolean(user) || active === 'documents' || active === 'chat'
  const libraryHref = activeWorkspaceSlug
    ? `/workspaces/${activeWorkspaceSlug}`
    : '/documents'

  if (workspaceMode) {
    return (
      <header data-app-nav data-nav-mode="workspace" className={headerClassName}>
        <div className={headerGridClassName}>
          <div
            data-nav-zone="left"
            className="flex min-w-0 items-center gap-2 justify-self-start"
          >
            <MobileNav />
            <HtmlDocsLogo href="/documents" variant="terminal" size="sm" caret={false} />
            <WorkspaceSwitcher activeSlug={activeWorkspaceSlug} />
          </div>
          <div
            data-nav-zone="center"
            className="hidden w-full min-w-0 lg:block"
          >
            {documentsLibrary && <DocumentsLibrarySearch />}
          </div>
          <nav
            data-nav-zone="right"
            className="col-start-2 flex shrink-0 items-center gap-1 justify-self-end lg:col-start-3"
            aria-label="Workspace navigation"
          >
            <Link
              href={libraryHref}
              className={`hidden rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors sm:inline-flex ${
                active === 'documents'
                  ? 'bg-accent-soft text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
              aria-current={active === 'documents' ? 'page' : undefined}
            >
              Library
            </Link>
            <Link
              href="/chat"
              className={`hidden rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors sm:inline-flex ${
                active === 'chat'
                  ? 'bg-accent-soft text-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              }`}
              aria-current={active === 'chat' ? 'page' : undefined}
            >
              Docsmith
            </Link>
            <NotificationBell />
            <UserMenu />
          </nav>
        </div>
      </header>
    )
  }

  return (
    <header
      data-app-nav
      data-public-nav
      data-nav-mode="public"
      className={headerClassName}
    >
      <div className={headerGridClassName}>
        <div
          data-nav-zone="left"
          className="flex min-w-0 items-center gap-2 justify-self-start"
        >
          <MobileNav />
          <HtmlDocsLogo href="/" variant="terminal" size="sm" caret={false} />
        </div>

        <div data-nav-zone="center" className="hidden lg:block" aria-hidden="true" />

        <nav
          data-nav-zone="right"
          className="col-start-2 flex items-center gap-1 justify-self-end whitespace-nowrap lg:col-start-3"
          aria-label="Primary navigation"
        >
          {links.map((link, index) => (
            <Link
              key={link.key}
              href={link.href}
              aria-current={active === link.key ? 'page' : undefined}
              className={`hidden rounded-md px-2.5 py-2 text-sm transition-colors hover:text-foreground sm:inline-flex ${
                index === 2 ? 'md:inline-flex' : ''
              } ${
                active === link.key ? 'text-foreground' : 'text-muted-foreground'
              } ${focus}`}
            >
              {link.label}
            </Link>
          ))}

          {user ? (
            <>
              <Link
                href="/documents"
                className={`ml-1 inline-flex rounded-md bg-foreground px-3.5 py-2 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}
              >
                Open drive
              </Link>
              <NotificationBell />
              <UserMenu />
            </>
          ) : (
            <>
              <Link
                href="/auth/login"
                className={`ml-1 hidden rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground min-[420px]:inline-flex ${focus}`}
              >
                Sign in
              </Link>
              <Link
                href="/auth/sign-up"
                className={`inline-flex rounded-md bg-foreground px-3.5 py-2 text-sm font-semibold text-background transition-colors hover:bg-foreground/85 ${focus}`}
              >
                Open drive
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  )
}

'use client'

import Link from 'next/link'
import { FileText } from 'lucide-react'
import { useAuth } from '@/lib/auth-context'
import { UserMenu } from '@/components/user-menu'
import { MobileNav } from '@/components/mobile-nav'
import { NotificationBell } from '@/components/notification-bell'

/**
 * The app's standard top navigation bar (logo + section links + user menu).
 * Mirrors the inline header used by /create, /convert, /slides. Pass `active`
 * to highlight the current section.
 */
const NAV_LINK =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-accent transition-colors hover:bg-accent/10 hover:text-accent-deep'
const NAV_LINK_ACTIVE =
  'hidden sm:inline-flex rounded-md px-2.5 py-1.5 text-sm font-medium text-foreground bg-accent-soft transition-colors'

export type AppNavKey =
  | 'create'
  | 'convert'
  | 'slides'
  | 'artifacts'
  | 'developers'
  | 'pricing'
  | 'documents'

/**
 * Slides and Artifacts are deliberately absent here — they're demoted
 * surfaces, reachable from the mobile drawer, page footers, and the
 * user menu rather than the primary nav.
 */
const LINKS: { key: AppNavKey; href: string; label: string }[] = [
  { key: 'create', href: '/create', label: 'Create' },
  { key: 'convert', href: '/convert', label: 'Convert' },
  { key: 'developers', href: '/developers', label: 'Developers' },
  { key: 'pricing', href: '/pricing', label: 'Pricing' },
]

export function AppNav({ active }: { active?: AppNavKey }) {
  const { user } = useAuth()

  return (
    <header
      className="sticky top-0 z-40 border-b bg-background/95 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/85"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="mx-auto flex max-w-full items-center justify-between gap-2 px-4 py-3 sm:px-8 sm:py-4">
        <div className="flex items-center gap-2 min-w-0">
          <MobileNav />
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <FileText className="size-5 shrink-0 text-accent" />
            <span className="truncate font-semibold">HTML Docs</span>
          </Link>
        </div>
        <nav className="flex shrink-0 items-center gap-1 sm:gap-4">
          {LINKS.map((l) => (
            <Link
              key={l.key}
              href={l.href}
              className={active === l.key ? NAV_LINK_ACTIVE : NAV_LINK}
              aria-current={active === l.key ? 'page' : undefined}
            >
              {l.label}
            </Link>
          ))}
          {user ? (
            <>
              <Link
                href="/documents"
                className={active === 'documents' ? NAV_LINK_ACTIVE : NAV_LINK}
                aria-current={active === 'documents' ? 'page' : undefined}
              >
                Library
              </Link>
              <NotificationBell />
              <UserMenu />
            </>
          ) : (
            <Link href="/auth/login" className={NAV_LINK}>
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}

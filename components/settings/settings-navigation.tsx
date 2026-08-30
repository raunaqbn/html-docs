'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  ArrowLeft,
  Building2,
  CreditCard,
  KeyRound,
  Plug,
  Settings2,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const settingsItems = [
  { href: '/settings/workspaces', label: 'Workspaces', icon: Building2 },
  { href: '/settings/api-keys', label: 'API keys', icon: KeyRound },
  { href: '/settings/integrations', label: 'Integrations', icon: Plug },
  { href: '/settings/billing', label: 'Billing', icon: CreditCard },
] as const

const itemClass =
  'flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-citron-signal focus-visible:ring-offset-2'

export function SettingsNavigation() {
  const pathname = usePathname()

  const items = settingsItems.map(({ href, label, icon: Icon }) => {
    const active = pathname === href || pathname.startsWith(`${href}/`)
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          itemClass,
          'shrink-0',
          active
            ? 'bg-accent-soft font-semibold text-foreground'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
      >
        <Icon className="size-[18px] shrink-0" />
        <span>{label}</span>
      </Link>
    )
  })

  return (
    <>
      <aside className="hidden w-[220px] shrink-0 border-r border-border bg-card md:flex md:flex-col">
        <nav className="flex-1 px-3 py-5" aria-label="Settings navigation">
          <p className="eyebrow mb-3 flex items-center gap-2 px-3 text-[10px]">
            <Settings2 className="size-3.5" />
            Settings
          </p>
          <div className="space-y-0.5">{items}</div>
          <div className="mt-6 border-t border-border pt-4">
            <Link
              href="/documents"
              className={cn(
                itemClass,
                'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              <ArrowLeft className="size-[18px] shrink-0" />
              Back to Library
            </Link>
          </div>
        </nav>
      </aside>

      <nav
        className="flex gap-1 overflow-x-auto border-b border-border bg-card px-4 py-2 md:hidden"
        aria-label="Settings navigation"
      >
        {items}
      </nav>
    </>
  )
}

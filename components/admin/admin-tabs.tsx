'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const TABS = [
  { label: 'Overview', href: '/admin' },
  { label: 'Features', href: '/admin/features' },
  { label: 'Retention', href: '/admin/retention' },
  { label: 'Activity', href: '/admin/activity' },
  { label: 'Backlinks', href: '/admin/backlinks' },
  { label: 'Users', href: '/admin/users' },
  { label: 'Enterprise', href: '/admin/enterprise' },
]

export function AdminTabs() {
  const pathname = usePathname()

  return (
    <nav
      className="border-b overflow-x-auto"
      style={{ borderColor: 'var(--border)' }}
    >
      <div className="mx-auto max-w-6xl px-8 flex gap-0">
        {TABS.map((tab) => {
          const isActive =
            tab.href === '/admin'
              ? pathname === '/admin' || pathname === '/admin/'
              : pathname.startsWith(tab.href)

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={
                'px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ' +
                (isActive
                  ? 'border-accent text-accent'
                  : 'border-transparent text-muted-foreground hover:text-foreground')
              }
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, FileText, PenLine, Newspaper, Code, FolderOpen, ArrowRightLeft, Tag, Presentation } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from '@/components/ui/sheet'

const NAV_ITEMS = [
  { href: '/documents', label: 'My documents', icon: FolderOpen },
  { href: '/create', label: 'Create', icon: PenLine },
  { href: '/convert', label: 'Convert', icon: ArrowRightLeft },
  { href: '/slides', label: 'Slides', icon: Presentation },
  { href: '/artifacts', label: 'Artifacts', icon: Newspaper },
  { href: '/developers', label: 'Developers', icon: Code },
  { href: '/pricing', label: 'Pricing', icon: Tag },
]

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          className="sm:hidden flex items-center justify-center h-8 w-8 rounded-md hover:bg-accent/10 transition-colors"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5 text-accent" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="w-64 p-0">
        <SheetTitle className="sr-only">Navigation</SheetTitle>
        <div className="flex items-center gap-2 px-4 py-4 border-b" style={{ borderColor: 'var(--border)' }}>
          <FileText className="size-5 text-accent shrink-0" />
          <span className="font-semibold">HTML Docs</span>
        </div>
        <nav className="flex flex-col py-2">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || (href !== '/' && pathname?.startsWith(href))
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${
                  isActive
                    ? 'text-foreground bg-accent-soft'
                    : 'text-foreground hover:bg-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            )
          })}
        </nav>
      </SheetContent>
    </Sheet>
  )
}

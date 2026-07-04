'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, FileText, PenLine, Newspaper, Code, FolderOpen, ArrowRightLeft, Tag, Presentation, LogIn } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from '@/components/ui/sheet'
import { useAuth } from '@/lib/auth-context'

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
  const { user, loading } = useAuth()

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

        {/* Sign in / Sign up — only shown when not authenticated */}
        {!loading && !user && (
          <div className="border-t px-4 py-4 mt-auto flex flex-col gap-2" style={{ borderColor: 'var(--border)' }}>
            <Link
              href="/auth/login"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium rounded-lg text-foreground hover:bg-muted transition-colors"
            >
              <LogIn className="h-4 w-4" />
              Sign in
            </Link>
            <Link
              href="/auth/sign-up"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center px-4 py-2.5 text-sm font-medium rounded-lg bg-accent text-accent-foreground hover:bg-accent-deep transition-colors"
            >
              Sign up
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
